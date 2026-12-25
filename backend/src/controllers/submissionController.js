const { pool, query } = require('../config/db');

/**
 * POST /api/submissions/confirm
 * Supports BOTH:
 * - INDIVIDUAL assignments (student acknowledges their own submission)
 * - GROUP assignments (ONLY the group LEADER can acknowledge; acknowledgment is
 *   atomically reflected across ALL group members via submission_acknowledgments!)
 *
 * Body: { assignmentId, groupId?, confirmed: true, note?: "" }
 */
async function confirmSubmission(req, res, next) {
  const assignmentId = Number(req.body.assignmentId);
  const groupId = req.body.groupId ? Number(req.body.groupId) : null;
  const { confirmed, note = '' } = req.body;

  if (!Number.isInteger(assignmentId) || assignmentId <= 0) {
    return res.status(400).json({ error: 'Valid assignmentId is required.' });
  }

  if (confirmed !== true) {
    return res.status(400).json({
      error: 'Please complete the two-step confirmation before acknowledging.',
    });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const assignmentRes = await client.query(
      `SELECT id, title, submission_type, assign_to, course_id
       FROM assignments
       WHERE id = $1`,
      [assignmentId]
    );

    if (assignmentRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Assignment not found.' });
    }

    const assignment = assignmentRes.rows[0];

    // CASE 1: INDIVIDUAL ASSIGNMENT
    if (assignment.submission_type === 'INDIVIDUAL') {
      const existing = await client.query(
        `SELECT id FROM submissions
         WHERE assignment_id = $1 AND student_user_id = $2 AND group_id IS NULL`,
        [assignmentId, req.user.userId]
      );

      if (existing.rows.length > 0) {
        await client.query('ROLLBACK');
        return res.status(409).json({
          error: 'You have already acknowledged this individual assignment.',
        });
      }

      const subRes = await client.query(
        `INSERT INTO submissions
           (assignment_id, group_id, student_user_id, confirmed_by, status, note, confirmed_at, acknowledged_at)
         VALUES ($1, NULL, $2, $2, 'ACKNOWLEDGED', $3, NOW(), NOW())
         RETURNING id, assignment_id, group_id, student_user_id, confirmed_by, status, note, confirmed_at, acknowledged_at`,
        [assignmentId, req.user.userId, String(note).trim()]
      );

      const submission = subRes.rows[0];

      await client.query(
        `INSERT INTO submission_acknowledgments
           (submission_id, assignment_id, user_id, acknowledged_by, group_id, acknowledged_at)
         VALUES ($1, $2, $3, $3, NULL, $4)`,
        [submission.id, assignmentId, req.user.userId, submission.acknowledged_at]
      );

      await client.query('COMMIT');

      return res.status(201).json({
        message: `Acknowledged "${assignment.title}".`,
        submission,
        reflectedMemberCount: 1,
      });
    }

    // CASE 2: GROUP ASSIGNMENT — ONLY GROUP LEADER CAN ACKNOWLEDGE
    if (!Number.isInteger(groupId) || groupId <= 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        error: 'A valid groupId is required for group assignments.',
      });
    }

    const memberCheck = await client.query(
      'SELECT role_in_group FROM group_members WHERE group_id = $1 AND user_id = $2',
      [groupId, req.user.userId]
    );

    if (memberCheck.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(403).json({
        error: 'You are not a member of this group.',
      });
    }

    if (memberCheck.rows[0].role_in_group !== 'LEADER') {
      await client.query('ROLLBACK');
      return res.status(403).json({
        error: 'Only the group leader can acknowledge a group assignment submission.',
      });
    }

    if (assignment.assign_to === 'SPECIFIC') {
      const targetCheck = await client.query(
        'SELECT id FROM assignment_targets WHERE assignment_id = $1 AND group_id = $2',
        [assignmentId, groupId]
      );

      if (targetCheck.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(403).json({
          error: 'This assignment is not assigned to the selected group.',
        });
      }
    }

    const existing = await client.query(
      'SELECT id FROM submissions WHERE assignment_id = $1 AND group_id = $2',
      [assignmentId, groupId]
    );

    if (existing.rows.length > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        error: 'Your group has already acknowledged this assignment.',
      });
    }

    const subRes = await client.query(
      `INSERT INTO submissions
         (assignment_id, group_id, student_user_id, confirmed_by, status, note, confirmed_at, acknowledged_at)
       VALUES ($1, $2, NULL, $3, 'ACKNOWLEDGED', $4, NOW(), NOW())
       RETURNING id, assignment_id, group_id, confirmed_by, status, note, confirmed_at, acknowledged_at`,
      [assignmentId, groupId, req.user.userId, String(note).trim()]
    );

    const submission = subRes.rows[0];

    // Reflect acknowledgment across EVERY member of this group atomically!
    const membersRes = await client.query(
      'SELECT user_id FROM group_members WHERE group_id = $1',
      [groupId]
    );

    for (const m of membersRes.rows) {
      await client.query(
        `INSERT INTO submission_acknowledgments
           (submission_id, assignment_id, user_id, acknowledged_by, group_id, acknowledged_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (assignment_id, user_id, group_id) DO NOTHING`,
        [
          submission.id,
          assignmentId,
          m.user_id,
          req.user.userId,
          groupId,
          submission.acknowledged_at,
        ]
      );
    }

    await client.query('COMMIT');

    return res.status(201).json({
      message: `Submission acknowledged for "${assignment.title}" and synced to all ${membersRes.rows.length} group member(s).`,
      submission,
      reflectedMemberCount: membersRes.rows.length,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    return next(err);
  } finally {
    client.release();
  }
}

/**
 * GET /api/submissions/group/:groupId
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
         a.submission_type,
         a.due_date,
         s.group_id,
         s.status,
         s.note,
         s.confirmed_at,
         s.acknowledged_at,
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
