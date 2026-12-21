const { pool, query } = require('../config/db');

function normalizeGroupIds(targetGroupIds) {
  if (!Array.isArray(targetGroupIds)) return [];
  return [...new Set(targetGroupIds.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0))];
}

/**
 * GET /api/admin/groups
 * Returns all groups, their members, and submission progress.
 */
async function getAllGroups(_req, res, next) {
  try {
    const result = await query(
      `SELECT
         g.id,
         g.name,
         g.description,
         g.created_at,
         creator.name AS created_by_name,
         COALESCE(
           (
             SELECT json_agg(
               json_build_object(
                 'id', u.id,
                 'name', u.name,
                 'email', u.email,
                 'student_id', u.student_id,
                 'role_in_group', gm.role_in_group
               )
               ORDER BY CASE WHEN gm.role_in_group = 'LEADER' THEN 0 ELSE 1 END, u.name ASC
             )
             FROM group_members gm
             JOIN users u ON u.id = gm.user_id
             WHERE gm.group_id = g.id
           ),
           '[]'::json
         ) AS members,
         (
           SELECT COUNT(*)::int
           FROM assignments a
           WHERE a.assign_to = 'ALL'
              OR EXISTS (
                SELECT 1 FROM assignment_targets at
                WHERE at.assignment_id = a.id AND at.group_id = g.id
              )
         ) AS total_assignments,
         (
           SELECT COUNT(*)::int
           FROM submissions s
           JOIN assignments a ON a.id = s.assignment_id
           WHERE s.group_id = g.id
             AND (
               a.assign_to = 'ALL'
               OR EXISTS (
                 SELECT 1 FROM assignment_targets at
                 WHERE at.assignment_id = a.id AND at.group_id = g.id
               )
             )
         ) AS submitted_count
       FROM groups g
       JOIN users creator ON creator.id = g.created_by
       ORDER BY g.created_at DESC`
    );

    const groups = result.rows.map((g) => ({
      ...g,
      member_count: g.members.length,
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
 * GET /api/admin/assignments
 * Lists every assignment with target groups and completion counts.
 */
async function listAdminAssignments(_req, res, next) {
  try {
    const totalGroupsRes = await query('SELECT COUNT(*)::int AS count FROM groups');
    const totalGroups = totalGroupsRes.rows[0].count;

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
         u.name AS created_by_name,
         COALESCE(
           (
             SELECT json_agg(
               json_build_object('id', g.id, 'name', g.name)
               ORDER BY g.name ASC
             )
             FROM assignment_targets at
             JOIN groups g ON g.id = at.group_id
             WHERE at.assignment_id = a.id
           ),
           '[]'::json
         ) AS target_groups,
         (
           SELECT COUNT(*)::int
           FROM submissions s
           WHERE s.assignment_id = a.id
             AND (
               a.assign_to = 'ALL'
               OR EXISTS (
                 SELECT 1 FROM assignment_targets at
                 WHERE at.assignment_id = a.id AND at.group_id = s.group_id
               )
             )
         ) AS submitted_group_count
       FROM assignments a
       JOIN users u ON u.id = a.created_by
       ORDER BY a.created_at DESC`
    );

    const assignments = result.rows.map((a) => {
      const assignedGroupCount =
        a.assign_to === 'ALL' ? totalGroups : a.target_groups.length;
      return {
        ...a,
        target_group_ids: a.target_groups.map((g) => g.id),
        assigned_group_count: assignedGroupCount,
        completion_percent:
          assignedGroupCount > 0
            ? Math.round((a.submitted_group_count / assignedGroupCount) * 100)
            : 0,
      };
    });

    return res.status(200).json({ assignments });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/admin/assignments
 * Creates a new assignment and optional target group mappings atomically.
 */
async function createAssignment(req, res, next) {
  const {
    title,
    description = '',
    dueDate,
    onedriveLink,
    assignTo = 'ALL',
    targetGroupIds = [],
  } = req.body;

  if (!title || !title.trim() || !dueDate || !onedriveLink || !onedriveLink.trim()) {
    return res.status(400).json({
      error: 'Title, due date, and OneDrive link are required.',
    });
  }

  if (!['ALL', 'SPECIFIC'].includes(assignTo)) {
    return res.status(400).json({ error: 'assignTo must be ALL or SPECIFIC.' });
  }

  const groupIds = normalizeGroupIds(targetGroupIds);
  if (assignTo === 'SPECIFIC' && groupIds.length === 0) {
    return res.status(400).json({
      error: 'Please select at least one group when assigning to specific groups.',
    });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const inserted = await client.query(
      `INSERT INTO assignments (title, description, due_date, onedrive_link, assign_to, created_by)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, title, description, due_date, onedrive_link, assign_to, created_by, created_at, updated_at`,
      [
        title.trim(),
        description.trim(),
        new Date(dueDate).toISOString(),
        onedriveLink.trim(),
        assignTo,
        req.user.userId,
      ]
    );

    const assignment = inserted.rows[0];

    if (assignTo === 'SPECIFIC') {
      for (const groupId of groupIds) {
        await client.query(
          `INSERT INTO assignment_targets (assignment_id, group_id)
           VALUES ($1, $2)
           ON CONFLICT (assignment_id, group_id) DO NOTHING`,
          [assignment.id, groupId]
        );
      }
    }

    await client.query('COMMIT');

    return res.status(201).json({
      message: 'Assignment created successfully.',
      assignment,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    return next(err);
  } finally {
    client.release();
  }
}

/**
 * PUT /api/admin/assignments/:id
 * Updates an assignment and refreshes target groups atomically.
 */
async function updateAssignment(req, res, next) {
  const assignmentId = Number(req.params.id);
  const {
    title,
    description = '',
    dueDate,
    onedriveLink,
    assignTo = 'ALL',
    targetGroupIds = [],
  } = req.body;

  if (!Number.isInteger(assignmentId) || assignmentId <= 0) {
    return res.status(400).json({ error: 'Invalid assignment ID.' });
  }

  if (!title || !title.trim() || !dueDate || !onedriveLink || !onedriveLink.trim()) {
    return res.status(400).json({
      error: 'Title, due date, and OneDrive link are required.',
    });
  }

  if (!['ALL', 'SPECIFIC'].includes(assignTo)) {
    return res.status(400).json({ error: 'assignTo must be ALL or SPECIFIC.' });
  }

  const groupIds = normalizeGroupIds(targetGroupIds);
  if (assignTo === 'SPECIFIC' && groupIds.length === 0) {
    return res.status(400).json({
      error: 'Please select at least one group when assigning to specific groups.',
    });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const updated = await client.query(
      `UPDATE assignments
       SET title = $1,
           description = $2,
           due_date = $3,
           onedrive_link = $4,
           assign_to = $5,
           updated_at = NOW()
       WHERE id = $6
       RETURNING id, title, description, due_date, onedrive_link, assign_to, created_by, created_at, updated_at`,
      [
        title.trim(),
        description.trim(),
        new Date(dueDate).toISOString(),
        onedriveLink.trim(),
        assignTo,
        assignmentId,
      ]
    );

    if (updated.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Assignment not found.' });
    }

    // Replace target group mappings cleanly
    await client.query(
      'DELETE FROM assignment_targets WHERE assignment_id = $1',
      [assignmentId]
    );

    if (assignTo === 'SPECIFIC') {
      for (const groupId of groupIds) {
        await client.query(
          `INSERT INTO assignment_targets (assignment_id, group_id)
           VALUES ($1, $2)
           ON CONFLICT (assignment_id, group_id) DO NOTHING`,
          [assignmentId, groupId]
        );
      }
    }

    await client.query('COMMIT');

    return res.status(200).json({
      message: 'Assignment updated successfully.',
      assignment: updated.rows[0],
    });
  } catch (err) {
    await client.query('ROLLBACK');
    return next(err);
  } finally {
    client.release();
  }
}

/**
 * DELETE /api/admin/assignments/:id
 * Deletes an assignment (ON DELETE CASCADE removes targets & submissions).
 */
async function deleteAssignment(req, res, next) {
  try {
    const assignmentId = Number(req.params.id);
    if (!Number.isInteger(assignmentId) || assignmentId <= 0) {
      return res.status(400).json({ error: 'Invalid assignment ID.' });
    }

    const deleted = await query(
      'DELETE FROM assignments WHERE id = $1 RETURNING id, title',
      [assignmentId]
    );

    if (deleted.rows.length === 0) {
      return res.status(404).json({ error: 'Assignment not found.' });
    }

    return res.status(200).json({
      message: `Deleted "${deleted.rows[0].title}".`,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/admin/analytics
 * Summary KPI counts + chart-ready group performance & assignment completion data.
 */
async function getAnalytics(_req, res, next) {
  try {
    const countsResult = await query(
      `SELECT
         (SELECT COUNT(*)::int FROM users WHERE role = 'STUDENT') AS total_students,
         (SELECT COUNT(*)::int FROM groups) AS total_groups,
         (SELECT COUNT(*)::int FROM assignments) AS total_assignments,
         (SELECT COUNT(*)::int FROM submissions) AS total_submissions`
    );

    const groupPerfResult = await query(
      `SELECT
         g.id AS group_id,
         g.name AS group_name,
         (SELECT COUNT(*)::int FROM group_members gm WHERE gm.group_id = g.id) AS member_count,
         (
           SELECT COUNT(*)::int
           FROM assignments a
           WHERE a.assign_to = 'ALL'
              OR EXISTS (
                SELECT 1 FROM assignment_targets at
                WHERE at.assignment_id = a.id AND at.group_id = g.id
              )
         ) AS total_assigned,
         (
           SELECT COUNT(*)::int
           FROM submissions s
           JOIN assignments a ON a.id = s.assignment_id
           WHERE s.group_id = g.id
             AND (
               a.assign_to = 'ALL'
               OR EXISTS (
                 SELECT 1 FROM assignment_targets at
                 WHERE at.assignment_id = a.id AND at.group_id = g.id
               )
             )
         ) AS submitted_count
       FROM groups g
       ORDER BY submitted_count DESC, g.name ASC`
    );

    const groupPerformance = groupPerfResult.rows.map((g) => ({
      ...g,
      pending_count: Math.max(0, g.total_assigned - g.submitted_count),
      completion_percent:
        g.total_assigned > 0
          ? Math.round((g.submitted_count / g.total_assigned) * 100)
          : 0,
    }));

    const totalGroups = countsResult.rows[0].total_groups;
    const assignmentPerfResult = await query(
      `SELECT
         a.id AS assignment_id,
         a.title,
         a.due_date,
         a.assign_to,
         CASE
           WHEN a.assign_to = 'ALL' THEN $1::int
           ELSE (
             SELECT COUNT(*)::int
             FROM assignment_targets at
             WHERE at.assignment_id = a.id
           )
         END AS assigned_groups,
         (
           SELECT COUNT(*)::int
           FROM submissions s
           WHERE s.assignment_id = a.id
             AND (
               a.assign_to = 'ALL'
               OR EXISTS (
                 SELECT 1 FROM assignment_targets at
                 WHERE at.assignment_id = a.id AND at.group_id = s.group_id
               )
             )
         ) AS submitted_groups
       FROM assignments a
       ORDER BY a.due_date ASC`,
      [totalGroups]
    );

    const assignmentCompletion = assignmentPerfResult.rows.map((a) => ({
      ...a,
      pending_groups: Math.max(0, a.assigned_groups - a.submitted_groups),
      completion_percent:
        a.assigned_groups > 0
          ? Math.round((a.submitted_groups / a.assigned_groups) * 100)
          : 0,
    }));

    const totalExpected = groupPerformance.reduce((sum, g) => sum + g.total_assigned, 0);
    const totalConfirmed = groupPerformance.reduce((sum, g) => sum + g.submitted_count, 0);
    const overallCompletionPercent =
      totalExpected > 0 ? Math.round((totalConfirmed / totalExpected) * 100) : 0;

    return res.status(200).json({
      summary: {
        totalStudents: countsResult.rows[0].total_students,
        totalGroups,
        totalAssignments: countsResult.rows[0].total_assignments,
        totalSubmissions: totalConfirmed,
        totalExpectedSubmissions: totalExpected,
        overallCompletionPercent,
      },
      groupPerformance,
      assignmentCompletion,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/admin/tracking?assignmentId=optional
 * Returns both group-wise AND student-wise submission confirmation rows.
 */
async function getTracking(req, res, next) {
  try {
    const assignmentId = req.query.assignmentId ? Number(req.query.assignmentId) : null;
    if (req.query.assignmentId && (!Number.isInteger(assignmentId) || assignmentId <= 0)) {
      return res.status(400).json({ error: 'Invalid assignmentId filter.' });
    }

    const params = assignmentId ? [assignmentId] : [];
    const assignmentFilter = assignmentId ? 'AND a.id = $1' : '';

    // 1. Group-wise tracking: every (assignment, assigned group) pair + submission info
    const groupWiseResult = await query(
      `SELECT
         a.id AS assignment_id,
         a.title AS assignment_title,
         a.due_date,
         g.id AS group_id,
         g.name AS group_name,
         (SELECT COUNT(*)::int FROM group_members gm WHERE gm.group_id = g.id) AS member_count,
         COALESCE(s.status, 'PENDING') AS status,
         s.confirmed_at,
         s.note,
         cu.name AS confirmed_by_name
       FROM assignments a
       CROSS JOIN groups g
       LEFT JOIN submissions s
         ON s.assignment_id = a.id AND s.group_id = g.id
       LEFT JOIN users cu
         ON cu.id = s.confirmed_by
       WHERE (
         a.assign_to = 'ALL'
         OR EXISTS (
           SELECT 1 FROM assignment_targets at
           WHERE at.assignment_id = a.id AND at.group_id = g.id
         )
       )
       ${assignmentFilter}
       ORDER BY a.due_date ASC, g.name ASC`,
      params
    );

    // 2. Student-wise tracking: each student × their group(s) × assigned assignments
    const studentWiseResult = await query(
      `SELECT
         u.id AS student_user_id,
         u.name AS student_name,
         u.student_id,
         u.email,
         g.id AS group_id,
         g.name AS group_name,
         gm.role_in_group,
         a.id AS assignment_id,
         a.title AS assignment_title,
         a.due_date,
         COALESCE(s.status, 'PENDING') AS status,
         s.confirmed_at,
         (s.confirmed_by = u.id) AS confirmed_by_this_student
       FROM users u
       LEFT JOIN group_members gm ON gm.user_id = u.id
       LEFT JOIN groups g ON g.id = gm.group_id
       LEFT JOIN assignments a
         ON g.id IS NOT NULL
         AND (
           a.assign_to = 'ALL'
           OR EXISTS (
             SELECT 1 FROM assignment_targets at
             WHERE at.assignment_id = a.id AND at.group_id = g.id
           )
         )
         ${assignmentFilter}
       LEFT JOIN submissions s
         ON s.assignment_id = a.id AND s.group_id = g.id
       WHERE u.role = 'STUDENT'
       ORDER BY u.name ASC, a.due_date ASC`,
      params
    );

    return res.status(200).json({
      groupWise: groupWiseResult.rows,
      studentWise: studentWiseResult.rows,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getAllGroups,
  listAdminAssignments,
  createAssignment,
  updateAssignment,
  deleteAssignment,
  getAnalytics,
  getTracking,
};
