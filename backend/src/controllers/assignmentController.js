const { query } = require('../config/db');

/**
 * GET /api/assignments
 * For STUDENTS: returns assignments assigned to 'ALL' or targeted to any of
 * their groups (or filtered by ?groupId=X). Also attaches submission status
 * for the selected group so the frontend can render progress bars & badges.
 */
async function getAssignments(req, res, next) {
  try {
    const userId = req.user.userId;
    const requestedGroupId = req.query.groupId ? Number(req.query.groupId) : null;

    if (req.user.role === 'STUDENT') {
      // Find all groups this student belongs to
      const myGroupsResult = await query(
        `SELECT g.id, g.name
         FROM groups g
         JOIN group_members gm ON gm.group_id = g.id
         WHERE gm.user_id = $1
         ORDER BY g.created_at DESC`,
        [userId]
      );

      const myGroupIds = myGroupsResult.rows.map((g) => g.id);
      let activeGroupId = null;

      if (requestedGroupId) {
        if (!myGroupIds.includes(requestedGroupId)) {
          return res.status(403).json({
            error: 'You are not a member of the requested group.',
          });
        }
        activeGroupId = requestedGroupId;
      } else if (myGroupIds.length > 0) {
        activeGroupId = myGroupIds[0];
      }

      // If student has no group yet, still show all 'ALL' assignments so they can browse!
      if (!activeGroupId) {
        const result = await query(
          `SELECT
             a.id,
             a.title,
             a.description,
             a.due_date,
             a.onedrive_link,
             a.assign_to,
             a.created_at,
             u.name AS created_by_name,
             NULL AS submission_status,
             NULL AS confirmed_at,
             NULL AS confirmed_by_name,
             NULL AS submission_note
           FROM assignments a
           JOIN users u ON u.id = a.created_by
           WHERE a.assign_to = 'ALL'
           ORDER BY a.due_date ASC`
        );

        return res.status(200).json({
          activeGroupId: null,
          assignments: result.rows,
          summary: {
            total: result.rows.length,
            submitted: 0,
            pending: result.rows.length,
            progressPercent: 0,
          },
        });
      }

      const result = await query(
        `SELECT
           a.id,
           a.title,
           a.description,
           a.due_date,
           a.onedrive_link,
           a.assign_to,
           a.created_at,
           u.name AS created_by_name,
           s.status AS submission_status,
           s.confirmed_at,
           s.note AS submission_note,
           cu.name AS confirmed_by_name
         FROM assignments a
         JOIN users u ON u.id = a.created_by
         LEFT JOIN submissions s
           ON s.assignment_id = a.id AND s.group_id = $1
         LEFT JOIN users cu
           ON cu.id = s.confirmed_by
         WHERE a.assign_to = 'ALL'
            OR EXISTS (
              SELECT 1
              FROM assignment_targets at
              WHERE at.assignment_id = a.id AND at.group_id = $1
            )
         ORDER BY a.due_date ASC`,
        [activeGroupId]
      );

      const total = result.rows.length;
      const submitted = result.rows.filter(
        (row) => row.submission_status === 'SUBMITTED'
      ).length;
      const pending = total - submitted;
      const progressPercent = total > 0 ? Math.round((submitted / total) * 100) : 0;

      return res.status(200).json({
        activeGroupId,
        assignments: result.rows,
        summary: {
          total,
          submitted,
          pending,
          progressPercent,
        },
      });
    }

    // Fallback for ADMIN role (full admin endpoints will expand in Step 4)
    const adminResult = await query(
      `SELECT
         a.id,
         a.title,
         a.description,
         a.due_date,
         a.onedrive_link,
         a.assign_to,
         a.created_at,
         a.updated_at,
         u.name AS created_by_name
       FROM assignments a
       JOIN users u ON u.id = a.created_by
       ORDER BY a.created_at DESC`
    );

    return res.status(200).json({ assignments: adminResult.rows });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/assignments/:id
 * Returns a single assignment detail (checks student visibility if assign_to = 'SPECIFIC').
 */
async function getAssignmentById(req, res, next) {
  try {
    const assignmentId = Number(req.params.id);
    if (!Number.isInteger(assignmentId) || assignmentId <= 0) {
      return res.status(400).json({ error: 'Invalid assignment ID.' });
    }

    const result = await query(
      `SELECT
         a.id,
         a.title,
         a.description,
         a.due_date,
         a.onedrive_link,
         a.assign_to,
         a.created_at,
         a.updated_at,
         u.name AS created_by_name
       FROM assignments a
       JOIN users u ON u.id = a.created_by
       WHERE a.id = $1`,
      [assignmentId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Assignment not found.' });
    }

    const assignment = result.rows[0];

    if (req.user.role === 'STUDENT' && assignment.assign_to === 'SPECIFIC') {
      const accessCheck = await query(
        `SELECT 1
         FROM assignment_targets at
         JOIN group_members gm ON gm.group_id = at.group_id
         WHERE at.assignment_id = $1 AND gm.user_id = $2
         LIMIT 1`,
        [assignmentId, req.user.userId]
      );

      if (accessCheck.rows.length === 0) {
        return res.status(403).json({
          error: 'This assignment is not assigned to your group.',
        });
      }
    }

    return res.status(200).json({ assignment });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getAssignments,
  getAssignmentById,
};
