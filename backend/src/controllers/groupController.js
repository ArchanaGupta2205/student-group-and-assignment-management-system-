const { pool, query } = require('../config/db');

/**
 * POST /api/groups
 * Creates a group with the creator explicitly recorded as leader_id and LEADER member.
 */
async function createGroup(req, res, next) {
  const { name, description = '', courseId = null } = req.body;

  if (!name || !name.trim()) {
    return res.status(400).json({ error: 'Group name is required.' });
  }

  const parsedCourseId = courseId ? Number(courseId) : null;
  if (courseId && (!Number.isInteger(parsedCourseId) || parsedCourseId <= 0)) {
    return res.status(400).json({ error: 'Invalid course ID.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const groupResult = await client.query(
      `INSERT INTO groups (name, description, created_by, leader_id, course_id)
       VALUES ($1, $2, $3, $3, $4)
       RETURNING id, name, description, created_by, leader_id, course_id, created_at`,
      [name.trim(), description.trim(), req.user.userId, parsedCourseId]
    );

    const group = groupResult.rows[0];

    await client.query(
      `INSERT INTO group_members (group_id, user_id, role_in_group)
       VALUES ($1, $2, 'LEADER')`,
      [group.id, req.user.userId]
    );

    await client.query('COMMIT');

    return res.status(201).json({
      message: 'Group created successfully.',
      group: {
        ...group,
        my_role: 'LEADER',
        members: [
          {
            id: req.user.userId,
            role_in_group: 'LEADER',
          },
        ],
      },
    });
  } catch (err) {
    await client.query('ROLLBACK');
    return next(err);
  } finally {
    client.release();
  }
}

/**
 * GET /api/groups/my
 */
async function getMyGroups(req, res, next) {
  try {
    const userId = req.user.userId;

    const result = await query(
      `SELECT
         g.id,
         g.name,
         g.description,
         g.created_by,
         COALESCE(g.leader_id, g.created_by) AS leader_id,
         g.course_id,
         g.created_at,
         my_gm.role_in_group AS my_role,
         lu.name AS leader_name,
         COALESCE(
           (
             SELECT json_agg(
               json_build_object(
                 'id', u.id,
                 'name', u.name,
                 'email', u.email,
                 'student_id', u.student_id,
                 'role_in_group', gm2.role_in_group,
                 'joined_at', gm2.joined_at
               )
               ORDER BY
                 CASE WHEN gm2.role_in_group = 'LEADER' THEN 0 ELSE 1 END,
                 gm2.joined_at ASC
             )
             FROM group_members gm2
             JOIN users u ON u.id = gm2.user_id
             WHERE gm2.group_id = g.id
           ),
           '[]'::json
         ) AS members,
         (
           SELECT COUNT(*)::int
           FROM assignments a
           WHERE a.submission_type = 'GROUP'
             AND (
               a.assign_to = 'ALL'
               OR EXISTS (
                 SELECT 1 FROM assignment_targets at
                 WHERE at.assignment_id = a.id AND at.group_id = g.id
               )
             )
         ) AS total_assignments,
         (
           SELECT COUNT(*)::int
           FROM submissions s
           JOIN assignments a ON a.id = s.assignment_id
           WHERE s.group_id = g.id
             AND a.submission_type = 'GROUP'
         ) AS submitted_count
       FROM groups g
       JOIN group_members my_gm ON my_gm.group_id = g.id AND my_gm.user_id = $1
       LEFT JOIN users lu ON lu.id = COALESCE(g.leader_id, g.created_by)
       ORDER BY g.created_at DESC`,
      [userId]
    );

    const groups = result.rows.map((g) => ({
      ...g,
      progress_percent:
        g.total_assignments > 0
          ? Math.round((g.submitted_count / g.total_assignments) * 100)
          : 0,
    }));

    return res.status(200).json({ groups });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/groups/:groupId/members
 * Adds an existing student by email OR student_id.
 * Also reflects any already-acknowledged group submissions onto the new member.
 */
async function addGroupMember(req, res, next) {
  const groupId = Number(req.params.groupId);
  const rawIdentifier =
    req.body.identifier || req.body.email || req.body.studentId || '';
  const identifier = String(rawIdentifier).trim();

  if (!Number.isInteger(groupId) || groupId <= 0) {
    return res.status(400).json({ error: 'Invalid group ID.' });
  }

  if (!identifier) {
    return res.status(400).json({
      error: 'Please provide a student email or student ID.',
    });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const membershipCheck = await client.query(
      'SELECT role_in_group FROM group_members WHERE group_id = $1 AND user_id = $2',
      [groupId, req.user.userId]
    );

    if (membershipCheck.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(403).json({
        error: 'Only members of this group can add new members.',
      });
    }

    const studentResult = await client.query(
      `SELECT id, name, email, student_id, role
       FROM users
       WHERE LOWER(email) = LOWER($1) OR UPPER(student_id) = UPPER($1)`,
      [identifier]
    );

    if (studentResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({
        error: 'No registered student found with that email or student ID.',
      });
    }

    const student = studentResult.rows[0];

    if (student.role !== 'STUDENT') {
      await client.query('ROLLBACK');
      return res.status(400).json({
        error: 'Only student accounts can be added to a group.',
      });
    }

    const existingMember = await client.query(
      'SELECT id FROM group_members WHERE group_id = $1 AND user_id = $2',
      [groupId, student.id]
    );

    if (existingMember.rows.length > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        error: `${student.name} is already a member of this group.`,
      });
    }

    const inserted = await client.query(
      `INSERT INTO group_members (group_id, user_id, role_in_group)
       VALUES ($1, $2, 'MEMBER')
       RETURNING role_in_group, joined_at`,
      [groupId, student.id]
    );

    // Sync any existing group acknowledgments to this newly joined member
    await client.query(
      `INSERT INTO submission_acknowledgments
         (submission_id, assignment_id, user_id, acknowledged_by, group_id, acknowledged_at)
       SELECT s.id, s.assignment_id, $1, s.confirmed_by, s.group_id, s.acknowledged_at
       FROM submissions s
       WHERE s.group_id = $2
       ON CONFLICT (assignment_id, user_id, group_id) DO NOTHING`,
      [student.id, groupId]
    );

    await client.query('COMMIT');

    return res.status(201).json({
      message: `${student.name} added to the group.`,
      member: {
        id: student.id,
        name: student.name,
        email: student.email,
        student_id: student.student_id,
        role_in_group: inserted.rows[0].role_in_group,
        joined_at: inserted.rows[0].joined_at,
      },
    });
  } catch (err) {
    await client.query('ROLLBACK');
    return next(err);
  } finally {
    client.release();
  }
}

/**
 * DELETE /api/groups/:groupId/members/:memberId
 */
async function removeGroupMember(req, res, next) {
  try {
    const groupId = Number(req.params.groupId);
    const memberId = Number(req.params.memberId);

    if (!Number.isInteger(groupId) || !Number.isInteger(memberId)) {
      return res.status(400).json({ error: 'Invalid group or member ID.' });
    }

    const requesterMembership = await query(
      'SELECT role_in_group FROM group_members WHERE group_id = $1 AND user_id = $2',
      [groupId, req.user.userId]
    );

    if (requesterMembership.rows.length === 0) {
      return res.status(403).json({ error: 'You are not a member of this group.' });
    }

    const isLeader = requesterMembership.rows[0].role_in_group === 'LEADER';
    const isSelf = req.user.userId === memberId;

    if (!isLeader && !isSelf) {
      return res.status(403).json({
        error: 'Only the group leader can remove other members.',
      });
    }

    if (isLeader && isSelf) {
      return res.status(400).json({
        error: 'Group leaders cannot remove themselves.',
      });
    }

    const deleted = await query(
      'DELETE FROM group_members WHERE group_id = $1 AND user_id = $2 RETURNING id',
      [groupId, memberId]
    );

    if (deleted.rows.length === 0) {
      return res.status(404).json({ error: 'Member not found in this group.' });
    }

    return res.status(200).json({ message: 'Member removed from group.' });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createGroup,
  getMyGroups,
  addGroupMember,
  removeGroupMember,
};
