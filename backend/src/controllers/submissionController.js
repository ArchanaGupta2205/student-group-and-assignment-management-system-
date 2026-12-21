const { query } = require('../config/db');

/**
 * POST /api/submissions/confirm
 * Two-step submission confirmation:
 * Body: { assignmentId, groupId, confirmed: true, note?: "" }
 *
 * Interview point: Even though the UI shows a two-step modal
 * ("Yes, I have submitted" -> "Confirm"), we ALSO validate `confirmed === true`
 * on the backend because you should NEVER trust frontend-only checks.
 */
async function confirmSubmission(req, res, next) {
  try {
    const assignmentId = Number(req.body.assignmentId);
    const groupId = Number(req.body.groupId);
    const { confirmed, note = '' } = req.body;

    if (!Number.isInteger(assignmentId) || assignmentId <= 0) {
      return res.status(400).json({ error: 'Valid assignmentId is required.' });
    }

    if (!Number.isInteger(groupId) || groupId <= 0) {
      return res.status(400).json({ error: 'Valid groupId is required.' });
    }

    if (confirmed !== true) {
      return res.status(400).json({
        error: 'Please complete the two-step confirmation before submitting.',
      });
    }

    // 1. Verify the student belongs to this group
    const memberCheck = await query(
      'SELECT id FROM group_members WHERE group_id = $1 AND user_id = $2',
      [groupId, req.user.userId]
    );

    if (memberCheck.rows.length === 0) {
      return res.status(403).json({
        error: 'You can only confirm submissions for a group you belong to.',
      });
    }

    // 2. Verify the assignment exists and is assigned to this group
    const assignmentCheck = await query(
      `SELECT a.id, a.title, a.assign_to
       FROM assignments a
       WHERE a.id = $1`,
      [assignmentId]
    );

    if (assignmentCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Assignment not found.' });
    }

    const assignment = assignmentCheck.rows[0];

    if (assignment.assign_to === 'SPECIFIC') {
      const targetCheck = await query(
        'SELECT id FROM assignment_targets WHERE assignment_id = $1 AND group_id = $2',
        [assignmentId, groupId]
      );

      if (targetCheck.rows.length === 0) {
        return res.status(403).json({
          error: 'This assignment is not assigned to the selected group.',
        });
      }
    }

    // 3. Check if already submitted for this group + assignment
    const existing = await query(
      'SELECT id FROM submissions WHERE assignment_id = $1 AND group_id = $2',
      [assignmentId, groupId]
    );

    if (existing.rows.length > 0) {
      return res.status(409).json({
        error: 'Submission has already been confirmed for this group.',
      });
    }

    // 4. Insert confirmation record
    const result = await query(
      `INSERT INTO submissions (assignment_id, group_id, confirmed_by, status, note)
       VALUES ($1, $2, $3, 'SUBMITTED', $4)
       RETURNING id, assignment_id, group_id, confirmed_by, status, note, confirmed_at`,
      [assignmentId, groupId, req.user.userId, String(note).trim()]
    );

    return res.status(201).json({
      message: `Submission confirmed for "${assignment.title}".`,
      submission: result.rows[0],
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/submissions/group/:groupId
 * Lists all confirmed submissions for a group (members or ADMIN only).
 */
async function getGroupSubmissions(req, res, next) {
  try {
    const groupId = Number(req.params.groupId);
    if (!Number.isInteger(groupId) || groupId <= 0) {
      return res.status(400).json({ error: 'Invalid group ID.' });
    }

    if (req.user.role === 'STUDENT') {
      const memberCheck = await query(
        'SELECT id FROM group_members WHERE group_id = $1 AND user_id = $2',
        [groupId, req.user.userId]
      );

      if (memberCheck.rows.length === 0) {
        return res.status(403).json({
          error: 'You are not a member of this group.',
        });
      }
    }

    const result = await query(
      `SELECT
         s.id,
         s.assignment_id,
         a.title AS assignment_title,
         a.due_date,
         s.group_id,
         s.status,
         s.note,
         s.confirmed_at,
         u.name AS confirmed_by_name,
         u.student_id AS confirmed_by_student_id
       FROM submissions s
       JOIN assignments a ON a.id = s.assignment_id
       JOIN users u ON u.id = s.confirmed_by
       WHERE s.group_id = $1
       ORDER BY s.confirmed_at DESC`,
      [groupId]
    );

    return res.status(200).json({ submissions: result.rows });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  confirmSubmission,
  getGroupSubmissions,
};
