const { pool, query } = require('../config/db');

function normalizeGroupIds(targetGroupIds) {
  if (!Array.isArray(targetGroupIds)) return [];
  return [
    ...new Set(
      targetGroupIds
        .map((id) => Number(id))
        .filter((id) => Number.isInteger(id) && id > 0)
    ),
  ];
}

/**
 * GET /api/admin/groups
 */
async function getAllGroups(_req, res, next) {
  try {
    const result = await query(
      `SELECT
         g.id,
         g.name,
         g.description,
         g.created_at,
         COALESCE(g.leader_id, g.created_by) AS leader_id,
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
           WHERE s.group_id = g.id AND a.submission_type = 'GROUP'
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
 * GET /api/admin/assignments?courseId=optional
 */
async function listAdminAssignments(req, res, next) {
  try {
    const courseId = req.query.courseId ? Number(req.query.courseId) : null;
    const params = courseId ? [courseId] : [];
    const courseFilter = courseId ? 'WHERE a.course_id = $1' : '';

    const totalGroups = (await query('SELECT COUNT(*)::int AS count FROM groups')).rows[0].count;
    const totalStudents = (
      await query("SELECT COUNT(*)::int AS count FROM users WHERE role = 'STUDENT'")
    ).rows[0].count;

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
           SELECT COUNT(*)::int FROM submissions s WHERE s.assignment_id = a.id
         ) AS submitted_count,
         CASE
           WHEN a.course_id IS NOT NULL THEN (
             SELECT COUNT(*)::int FROM course_enrollments ce WHERE ce.course_id = a.course_id
           )
           ELSE 0
         END AS enrolled_student_count
       FROM assignments a
       LEFT JOIN courses c ON c.id = a.course_id
       JOIN users u ON u.id = a.created_by
       ${courseFilter}
       ORDER BY a.created_at DESC`,
      params
    );

    const assignments = result.rows.map((a) => {
      const assignedCount =
        a.submission_type === 'INDIVIDUAL'
          ? a.enrolled_student_count || totalStudents
          : a.assign_to === 'ALL'
          ? totalGroups
          : a.target_groups.length;
      return {
        ...a,
        target_group_ids: a.target_groups.map((g) => g.id),
        assigned_group_count: assignedCount,
        submitted_group_count: a.submitted_count,
        completion_percent:
          assignedCount > 0 ? Math.min(100, Math.round((a.submitted_count / assignedCount) * 100)) : 0,
      };
    });

    return res.status(200).json({ assignments });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/admin/assignments
 */
async function createAssignment(req, res, next) {
  const {
    courseId,
    title,
    description = '',
    dueDate,
    onedriveLink,
    submissionType = 'GROUP',
    assignTo = 'ALL',
    targetGroupIds = [],
  } = req.body;

  if (!title || !title.trim() || !dueDate || !onedriveLink || !onedriveLink.trim()) {
    return res.status(400).json({
      error: 'Title, due date, and OneDrive link are required.',
    });
  }

  if (!['INDIVIDUAL', 'GROUP'].includes(submissionType)) {
    return res.status(400).json({ error: 'submissionType must be INDIVIDUAL or GROUP.' });
  }

  if (!['ALL', 'SPECIFIC'].includes(assignTo)) {
    return res.status(400).json({ error: 'assignTo must be ALL or SPECIFIC.' });
  }

  const parsedCourseId = courseId ? Number(courseId) : null;
  if (courseId && (!Number.isInteger(parsedCourseId) || parsedCourseId <= 0)) {
    return res.status(400).json({ error: 'Invalid courseId.' });
  }

  const effectiveAssignTo = submissionType === 'INDIVIDUAL' ? 'ALL' : assignTo;
  const groupIds = normalizeGroupIds(targetGroupIds);
  if (effectiveAssignTo === 'SPECIFIC' && groupIds.length === 0) {
    return res.status(400).json({
      error: 'Please select at least one group when assigning to specific groups.',
    });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const inserted = await client.query(
      `INSERT INTO assignments
         (course_id, title, description, due_date, onedrive_link, submission_type, assign_to, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, course_id, title, description, due_date, onedrive_link, submission_type, assign_to, created_by, created_at, updated_at`,
      [
        parsedCourseId,
        title.trim(),
        description.trim(),
        new Date(dueDate).toISOString(),
        onedriveLink.trim(),
        submissionType,
        effectiveAssignTo,
        req.user.userId,
      ]
    );

    const assignment = inserted.rows[0];

    if (effectiveAssignTo === 'SPECIFIC') {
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
 */
async function updateAssignment(req, res, next) {
  const assignmentId = Number(req.params.id);
  const {
    courseId,
    title,
    description = '',
    dueDate,
    onedriveLink,
    submissionType = 'GROUP',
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

  if (!['INDIVIDUAL', 'GROUP'].includes(submissionType)) {
    return res.status(400).json({ error: 'submissionType must be INDIVIDUAL or GROUP.' });
  }

  const parsedCourseId = courseId ? Number(courseId) : null;
  const effectiveAssignTo = submissionType === 'INDIVIDUAL' ? 'ALL' : assignTo;
  const groupIds = normalizeGroupIds(targetGroupIds);

  if (effectiveAssignTo === 'SPECIFIC' && groupIds.length === 0) {
    return res.status(400).json({
      error: 'Please select at least one group when assigning to specific groups.',
    });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const updated = await client.query(
      `UPDATE assignments
       SET course_id = $1,
           title = $2,
           description = $3,
           due_date = $4,
           onedrive_link = $5,
           submission_type = $6,
           assign_to = $7,
           updated_at = NOW()
       WHERE id = $8
       RETURNING id, course_id, title, description, due_date, onedrive_link, submission_type, assign_to, created_by, created_at, updated_at`,
      [
        parsedCourseId,
        title.trim(),
        description.trim(),
        new Date(dueDate).toISOString(),
        onedriveLink.trim(),
        submissionType,
        effectiveAssignTo,
        assignmentId,
      ]
    );

    if (updated.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Assignment not found.' });
    }

    await client.query('DELETE FROM assignment_targets WHERE assignment_id = $1', [assignmentId]);

    if (effectiveAssignTo === 'SPECIFIC') {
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

    return res.status(200).json({ message: `Deleted "${deleted.rows[0].title}".` });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/admin/analytics
 */
async function getAnalytics(_req, res, next) {
  try {
    const countsResult = await query(
      `SELECT
         (SELECT COUNT(*)::int FROM users WHERE role = 'STUDENT') AS total_students,
         (SELECT COUNT(*)::int FROM courses) AS total_courses,
         (SELECT COUNT(*)::int FROM groups) AS total_groups,
         (SELECT COUNT(*)::int FROM assignments) AS total_assignments,
         (SELECT COUNT(*)::int FROM submissions) AS total_submissions`
    );

    const { total_students, total_courses, total_groups, total_assignments } = countsResult.rows[0];

    const groupPerfResult = await query(
      `SELECT
         g.id AS group_id,
         g.name AS group_name,
         (SELECT COUNT(*)::int FROM group_members gm WHERE gm.group_id = g.id) AS member_count,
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
         ) AS total_assigned,
         (
           SELECT COUNT(*)::int
           FROM submissions s
           JOIN assignments a ON a.id = s.assignment_id
           WHERE s.group_id = g.id AND a.submission_type = 'GROUP'
         ) AS submitted_count
       FROM groups g
       ORDER BY submitted_count DESC, g.name ASC`
    );

    const groupPerformance = groupPerfResult.rows.map((g) => ({
      ...g,
      pending_count: Math.max(0, g.total_assigned - g.submitted_count),
      completion_percent:
        g.total_assigned > 0 ? Math.round((g.submitted_count / g.total_assigned) * 100) : 0,
    }));

    const assignmentPerfResult = await query(
      `SELECT
         a.id AS assignment_id,
         a.title,
         a.due_date,
         a.submission_type,
         a.assign_to,
         c.code AS course_code,
         CASE
           WHEN a.submission_type = 'INDIVIDUAL' THEN (
             SELECT COUNT(*)::int FROM course_enrollments ce WHERE ce.course_id = a.course_id
           )
           WHEN a.assign_to = 'ALL' THEN $1::int
           ELSE (
             SELECT COUNT(*)::int FROM assignment_targets at WHERE at.assignment_id = a.id
           )
         END AS assigned_groups,
         (
           SELECT COUNT(*)::int FROM submissions s WHERE s.assignment_id = a.id
         ) AS submitted_groups
       FROM assignments a
       LEFT JOIN courses c ON c.id = a.course_id
       ORDER BY a.due_date ASC`,
      [total_groups]
    );

    const assignmentCompletion = assignmentPerfResult.rows.map((a) => ({
      ...a,
      pending_groups: Math.max(0, a.assigned_groups - a.submitted_groups),
      completion_percent:
        a.assigned_groups > 0
          ? Math.min(100, Math.round((a.submitted_groups / a.assigned_groups) * 100))
          : 0,
    }));

    const totalExpected = assignmentCompletion.reduce((sum, a) => sum + a.assigned_groups, 0);
    const totalConfirmed = assignmentCompletion.reduce((sum, a) => sum + a.submitted_groups, 0);
    const overallCompletionPercent =
      totalExpected > 0 ? Math.min(100, Math.round((totalConfirmed / totalExpected) * 100)) : 0;

    return res.status(200).json({
      summary: {
        totalStudents: total_students,
        totalCourses: total_courses,
        totalGroups: total_groups,
        totalAssignments: total_assignments,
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
 * GET /api/admin/tracking?courseId=&assignmentId=&status=ALL|ACKNOWLEDGED|PENDING
 * Supports filtering both group-wise & student-wise submission tracking.
 */
async function getTracking(req, res, next) {
  try {
    const courseId = req.query.courseId ? Number(req.query.courseId) : null;
    const assignmentId = req.query.assignmentId ? Number(req.query.assignmentId) : null;
    const statusFilter = String(req.query.status || 'ALL').toUpperCase();

    const groupClauses = [];
    const groupParams = [];
    if (assignmentId) {
      groupParams.push(assignmentId);
      groupClauses.push(`a.id = $${groupParams.length}`);
    }
    if (courseId) {
      groupParams.push(courseId);
      groupClauses.push(`a.course_id = $${groupParams.length}`);
    }
    const extraGroupWhere = groupClauses.length ? `AND ${groupClauses.join(' AND ')}` : '';

    // 1. Group-wise tracking (for GROUP assignments)
    const groupWiseResult = await query(
      `SELECT
         a.id AS assignment_id,
         a.title AS assignment_title,
         a.course_id,
         c.code AS course_code,
         a.due_date,
         a.submission_type,
         g.id AS group_id,
         g.name AS group_name,
         (SELECT COUNT(*)::int FROM group_members gm WHERE gm.group_id = g.id) AS member_count,
         CASE WHEN s.id IS NOT NULL THEN 'ACKNOWLEDGED' ELSE 'PENDING' END AS status,
         COALESCE(s.acknowledged_at, s.confirmed_at) AS confirmed_at,
         s.note,
         cu.name AS confirmed_by_name
       FROM assignments a
       LEFT JOIN courses c ON c.id = a.course_id
       CROSS JOIN groups g
       LEFT JOIN submissions s
         ON s.assignment_id = a.id AND s.group_id = g.id
       LEFT JOIN users cu ON cu.id = s.confirmed_by
       WHERE a.submission_type = 'GROUP'
         AND (
           a.assign_to = 'ALL'
           OR EXISTS (
             SELECT 1 FROM assignment_targets at
             WHERE at.assignment_id = a.id AND at.group_id = g.id
           )
         )
         ${extraGroupWhere}
       ORDER BY a.due_date ASC, g.name ASC`,
      groupParams
    );

    // 2. Student-wise tracking (covers BOTH INDIVIDUAL & GROUP acknowledgments via submission_acknowledgments!)
    const studentClauses = [];
    const studentParams = [];
    if (assignmentId) {
      studentParams.push(assignmentId);
      studentClauses.push(`a.id = $${studentParams.length}`);
    }
    if (courseId) {
      studentParams.push(courseId);
      studentClauses.push(`a.course_id = $${studentParams.length}`);
    }
    const extraStudentWhere = studentClauses.length ? `AND ${studentClauses.join(' AND ')}` : '';

    const studentWiseResult = await query(
      `SELECT
         u.id AS student_user_id,
         u.name AS student_name,
         u.student_id,
         u.email,
         c.code AS course_code,
         a.id AS assignment_id,
         a.title AS assignment_title,
         a.submission_type,
         a.due_date,
         g.name AS group_name,
         CASE WHEN sa.id IS NOT NULL THEN 'ACKNOWLEDGED' ELSE 'PENDING' END AS status,
         sa.acknowledged_at AS confirmed_at,
         acu.name AS acknowledged_by_name,
         (sa.acknowledged_by = u.id) AS confirmed_by_this_student
       FROM users u
       JOIN course_enrollments ce ON ce.student_id = u.id
       JOIN courses c ON c.id = ce.course_id
       JOIN assignments a ON a.course_id = c.id
       LEFT JOIN LATERAL (
         SELECT g2.id, g2.name
         FROM groups g2
         JOIN group_members gm2 ON gm2.group_id = g2.id AND gm2.user_id = u.id
         ORDER BY g2.created_at DESC
         LIMIT 1
       ) g ON a.submission_type = 'GROUP'
       LEFT JOIN LATERAL (
         SELECT ack.id, ack.acknowledged_at, ack.acknowledged_by
         FROM submission_acknowledgments ack
         WHERE ack.assignment_id = a.id AND ack.user_id = u.id
         ORDER BY ack.acknowledged_at DESC
         LIMIT 1
       ) sa ON TRUE
       LEFT JOIN users acu ON acu.id = sa.acknowledged_by
       WHERE u.role = 'STUDENT'
         ${extraStudentWhere}
       ORDER BY u.name ASC, a.due_date ASC`,
      studentParams
    );

    const matchStatus = (row) => {
      if (statusFilter === 'ALL') return true;
      if (statusFilter === 'ACKNOWLEDGED' || statusFilter === 'SUBMITTED') {
        return row.status === 'ACKNOWLEDGED';
      }
      if (statusFilter === 'PENDING') return row.status === 'PENDING';
      return true;
    };

    return res.status(200).json({
      groupWise: groupWiseResult.rows.filter(matchStatus),
      studentWise: studentWiseResult.rows.filter(matchStatus),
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
