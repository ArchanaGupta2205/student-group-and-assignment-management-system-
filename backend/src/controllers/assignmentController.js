const { query } = require('../config/db');

/**
 * GET /api/assignments?courseId=&groupId=
 * Returns assignments with course details, submission_type, acknowledgment status,
 * and leader permission metadata for students.
 */
async function getAssignments(req, res, next) {
  try {
    const userId = req.user.userId;
    const requestedGroupId = req.query.groupId ? Number(req.query.groupId) : null;
    const requestedCourseId = req.query.courseId ? Number(req.query.courseId) : null;

    if (req.user.role === 'STUDENT') {
      const myGroupsRes = await query(
        `SELECT g.id, g.name, gm.role_in_group, lu.name AS leader_name
         FROM groups g
         JOIN group_members gm ON gm.group_id = g.id AND gm.user_id = $1
         LEFT JOIN users lu ON lu.id = COALESCE(g.leader_id, g.created_by)
         ORDER BY g.created_at DESC`,
        [userId]
      );

      const myGroups = myGroupsRes.rows;
      let activeGroup = null;
      if (requestedGroupId) {
        activeGroup = myGroups.find((g) => g.id === requestedGroupId) || null;
      } else if (myGroups.length > 0) {
        activeGroup = myGroups[0];
      }

      const activeGroupId = activeGroup ? activeGroup.id : null;
      const courseFilter = requestedCourseId ? 'AND a.course_id = $3' : '';
      const params = requestedCourseId
        ? [activeGroupId, userId, requestedCourseId]
        : [activeGroupId, userId];

      const result = await query(
        `SELECT
           a.id,
           a.course_id,
           c.code AS course_code,
           c.title AS course_title,
           a.title,
           a.description,
           a.due_date,
           a.onedrive_link,
           a.submission_type,
           a.assign_to,
           a.created_at,
           u.name AS created_by_name,
           COALESCE(gs.status, ins.status) AS submission_status,
           COALESCE(gs.confirmed_at, ins.confirmed_at, sa.acknowledged_at) AS confirmed_at,
           COALESCE(gs.note, ins.note) AS submission_note,
           COALESCE(gcu.name, acu.name) AS confirmed_by_name
         FROM assignments a
         LEFT JOIN courses c ON c.id = a.course_id
         JOIN users u ON u.id = a.created_by
         LEFT JOIN submissions gs
           ON a.submission_type = 'GROUP' AND gs.assignment_id = a.id AND gs.group_id = $1
         LEFT JOIN users gcu ON gcu.id = gs.confirmed_by
         LEFT JOIN submissions ins
           ON a.submission_type = 'INDIVIDUAL' AND ins.assignment_id = a.id AND ins.student_user_id = $2 AND ins.group_id IS NULL
         LEFT JOIN submission_acknowledgments sa
           ON sa.assignment_id = a.id AND sa.user_id = $2
           AND (
             (a.submission_type = 'INDIVIDUAL' AND sa.group_id IS NULL)
             OR (a.submission_type = 'GROUP' AND sa.group_id = $1)
           )
         LEFT JOIN users acu ON acu.id = sa.acknowledged_by
         WHERE (
           a.submission_type = 'INDIVIDUAL'
           OR a.assign_to = 'ALL'
           OR ($1 IS NOT NULL AND EXISTS (
             SELECT 1 FROM assignment_targets at
             WHERE at.assignment_id = a.id AND at.group_id = $1
           ))
         )
         ${courseFilter}
         ORDER BY a.due_date ASC`,
        params
      );

      const assignments = result.rows.map((a) => {
        const isGroup = a.submission_type === 'GROUP';
        const isAck = Boolean(a.submission_status || a.confirmed_at);
        return {
          ...a,
          status: isAck ? 'ACKNOWLEDGED' : 'PENDING',
          can_acknowledge: isGroup
            ? Boolean(activeGroup && activeGroup.role_in_group === 'LEADER' && !isAck)
            : !isAck,
          requires_leader: isGroup && Boolean(activeGroup) && activeGroup.role_in_group !== 'LEADER',
          leader_name: isGroup ? activeGroup?.leader_name || null : null,
        };
      });

      const total = assignments.length;
      const submitted = assignments.filter((row) => row.status === 'ACKNOWLEDGED').length;
      const pending = total - submitted;
      const progressPercent = total > 0 ? Math.round((submitted / total) * 100) : 0;

      return res.status(200).json({
        activeGroupId,
        assignments,
        summary: {
          total,
          submitted,
          pending,
          progressPercent,
        },
      });
    }

    const adminResult = await query(
      `SELECT
         a.id,
         a.course_id,
         c.code AS course_code,
         c.title AS course_title,
         a.title,
         a.description,
         a.due_date,
         a.onedrive_link,
         a.submission_type,
         a.assign_to,
         a.created_at,
         a.updated_at,
         u.name AS created_by_name
       FROM assignments a
       LEFT JOIN courses c ON c.id = a.course_id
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
         a.course_id,
         c.code AS course_code,
         c.title AS course_title,
         a.title,
         a.description,
         a.due_date,
         a.onedrive_link,
         a.submission_type,
         a.assign_to,
         a.created_at,
         a.updated_at,
         u.name AS created_by_name
       FROM assignments a
       LEFT JOIN courses c ON c.id = a.course_id
       JOIN users u ON u.id = a.created_by
       WHERE a.id = $1`,
      [assignmentId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Assignment not found.' });
    }

    return res.status(200).json({ assignment: result.rows[0] });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getAssignments,
  getAssignmentById,
};
