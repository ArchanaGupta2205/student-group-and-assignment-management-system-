const { query } = require('../config/db');

/**
 * Helper: fetches a student's active group (optional preferredGroupId)
 */
async function resolveStudentGroup(userId, requestedGroupId = null) {
  const groupsRes = await query(
    `SELECT
       g.id,
       g.name,
       g.description,
       g.leader_id,
       g.course_id,
       gm.role_in_group AS my_role,
       lu.name AS leader_name,
       lu.student_id AS leader_student_id
     FROM groups g
     JOIN group_members gm ON gm.group_id = g.id AND gm.user_id = $1
     LEFT JOIN users lu ON lu.id = COALESCE(g.leader_id, g.created_by)
     ORDER BY g.created_at DESC`,
    [userId]
  );

  const myGroups = groupsRes.rows;
  let activeGroup = null;

  if (requestedGroupId) {
    activeGroup = myGroups.find((g) => g.id === requestedGroupId) || null;
  } else if (myGroups.length > 0) {
    activeGroup = myGroups[0];
  }

  return { myGroups, activeGroup };
}

/**
 * GET /api/courses
 * - STUDENT: returns all enrolled courses with assignment counts & progress %
 * - ADMIN: returns courses taught with student count, assignment count, completion %
 */
async function getCourses(req, res, next) {
  try {
    if (req.user.role === 'STUDENT') {
      const userId = req.user.userId;
      const { activeGroup } = await resolveStudentGroup(userId);
      const groupIds = (
        await query('SELECT group_id FROM group_members WHERE user_id = $1', [userId])
      ).rows.map((r) => r.group_id);

      const coursesRes = await query(
        `SELECT
           c.id,
           c.code,
           c.title,
           c.description,
           c.semester,
           c.join_code,
           c.accent_color,
           c.created_at,
           u.name AS professor_name,
           ce.enrolled_at,
           (
             SELECT COUNT(*)::int FROM course_enrollments ce2 WHERE ce2.course_id = c.id
           ) AS student_count
         FROM course_enrollments ce
         JOIN courses c ON c.id = ce.course_id
         JOIN users u ON u.id = c.professor_id
         WHERE ce.student_id = $1
         ORDER BY c.code ASC`,
        [userId]
      );

      const enriched = [];
      for (const c of coursesRes.rows) {
        const assignmentsRes = await query(
          `SELECT a.id, a.submission_type, a.assign_to
           FROM assignments a
           WHERE a.course_id = $1
             AND (
               a.submission_type = 'INDIVIDUAL'
               OR a.assign_to = 'ALL'
               OR EXISTS (
                 SELECT 1 FROM assignment_targets at
                 WHERE at.assignment_id = a.id
                   AND at.group_id = ANY($2::int[])
               )
             )`,
          [c.id, groupIds.length > 0 ? groupIds : [-1]]
        );

        const totalAssignments = assignmentsRes.rows.length;
        const individualCount = assignmentsRes.rows.filter(
          (a) => a.submission_type === 'INDIVIDUAL'
        ).length;
        const groupCount = totalAssignments - individualCount;

        // Count acknowledgments for this student across BOTH individual & group assignments in this course
        const ackRes = await query(
          `SELECT COUNT(DISTINCT sa.assignment_id)::int AS count
           FROM submission_acknowledgments sa
           JOIN assignments a ON a.id = sa.assignment_id
           WHERE a.course_id = $1 AND sa.user_id = $2`,
          [c.id, userId]
        );

        // Also include group submissions if a group exists even without explicit row yet
        const completedCount = Math.min(totalAssignments, ackRes.rows[0].count);
        const pendingCount = Math.max(0, totalAssignments - completedCount);
        const progressPercent =
          totalAssignments > 0 ? Math.round((completedCount / totalAssignments) * 100) : 0;

        enriched.push({
          ...c,
          total_assignments: totalAssignments,
          individual_count: individualCount,
          group_count: groupCount,
          completed_count: completedCount,
          pending_count: pendingCount,
          progress_percent: progressPercent,
        });
      }

      return res.status(200).json({
        courses: enriched,
        hasGroup: Boolean(activeGroup),
        activeGroupName: activeGroup?.name || null,
      });
    }

    // ADMIN / PROFESSOR view
    const totalGroupsRes = await query('SELECT COUNT(*)::int AS count FROM groups');
    const totalGroups = totalGroupsRes.rows[0].count;

    const coursesRes = await query(
      `SELECT
         c.id,
         c.code,
         c.title,
         c.description,
         c.semester,
         c.join_code,
         c.accent_color,
         c.created_at,
         u.name AS professor_name,
         (
           SELECT COUNT(*)::int FROM course_enrollments ce WHERE ce.course_id = c.id
         ) AS student_count,
         (
           SELECT COUNT(*)::int FROM assignments a WHERE a.course_id = c.id
         ) AS assignment_count,
         (
           SELECT COUNT(*)::int
           FROM assignments a
           WHERE a.course_id = c.id AND a.submission_type = 'INDIVIDUAL'
         ) AS individual_count,
         (
           SELECT COUNT(*)::int
           FROM assignments a
           WHERE a.course_id = c.id AND a.submission_type = 'GROUP'
         ) AS group_count
       FROM courses c
       JOIN users u ON u.id = c.professor_id
       WHERE c.professor_id = $1
       ORDER BY c.code ASC`,
      [req.user.userId]
    );

    const courses = [];
    for (const c of coursesRes.rows) {
      const expectedGroupRes = await query(
        `SELECT COALESCE(SUM(
           CASE
             WHEN a.assign_to = 'ALL' THEN $2::int
             ELSE (SELECT COUNT(*)::int FROM assignment_targets at WHERE at.assignment_id = a.id)
           END
         ), 0)::int AS expected
         FROM assignments a
         WHERE a.course_id = $1 AND a.submission_type = 'GROUP'`,
        [c.id, totalGroups]
      );

      const expectedIndividualRes = await query(
        `SELECT (
           (SELECT COUNT(*)::int FROM assignments WHERE course_id = $1 AND submission_type = 'INDIVIDUAL')
           *
           (SELECT COUNT(*)::int FROM course_enrollments WHERE course_id = $1)
         )::int AS expected`,
        [c.id]
      );

      const confirmedRes = await query(
        `SELECT COUNT(*)::int AS count
         FROM submissions s
         JOIN assignments a ON a.id = s.assignment_id
         WHERE a.course_id = $1`,
        [c.id]
      );

      const totalExpected = expectedGroupRes.rows[0].expected + expectedIndividualRes.rows[0].expected;
      const totalConfirmed = confirmedRes.rows[0].count;
      const completionPercent =
        totalExpected > 0 ? Math.min(100, Math.round((totalConfirmed / totalExpected) * 100)) : 0;

      courses.push({
        ...c,
        total_expected: totalExpected,
        total_confirmed: totalConfirmed,
        pending_count: Math.max(0, totalExpected - totalConfirmed),
        completion_percent: completionPercent,
      });
    }

    return res.status(200).json({ courses });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/courses/available
 * Courses a student has not enrolled in yet.
 */
async function getAvailableCourses(req, res, next) {
  try {
    const result = await query(
      `SELECT
         c.id,
         c.code,
         c.title,
         c.description,
         c.semester,
         c.join_code,
         c.accent_color,
         u.name AS professor_name
       FROM courses c
       JOIN users u ON u.id = c.professor_id
       WHERE NOT EXISTS (
         SELECT 1 FROM course_enrollments ce
         WHERE ce.course_id = c.id AND ce.student_id = $1
       )
       ORDER BY c.code ASC`,
      [req.user.userId]
    );

    return res.status(200).json({ courses: result.rows });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/courses/enroll
 * Student joins a course using joinCode.
 */
async function enrollInCourse(req, res, next) {
  try {
    const joinCode = String(req.body.joinCode || '').trim().toUpperCase();
    if (!joinCode) {
      return res.status(400).json({ error: 'Please enter a course join code.' });
    }

    const courseRes = await query(
      'SELECT id, code, title FROM courses WHERE UPPER(join_code) = $1',
      [joinCode]
    );

    if (courseRes.rows.length === 0) {
      return res.status(404).json({ error: 'No course found with that join code.' });
    }

    const course = courseRes.rows[0];

    const exists = await query(
      'SELECT id FROM course_enrollments WHERE course_id = $1 AND student_id = $2',
      [course.id, req.user.userId]
    );

    if (exists.rows.length > 0) {
      return res.status(409).json({ error: `You are already enrolled in ${course.code}.` });
    }

    await query(
      'INSERT INTO course_enrollments (course_id, student_id) VALUES ($1, $2)',
      [course.id, req.user.userId]
    );

    return res.status(201).json({
      message: `Enrolled in ${course.code} — ${course.title}!`,
      course,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/courses
 * ADMIN creates a new course.
 */
async function createCourse(req, res, next) {
  try {
    const {
      code,
      title,
      description = '',
      semester = 'Fall 2026',
      joinCode,
      accentColor = 'indigo',
    } = req.body;

    if (!code || !code.trim() || !title || !title.trim()) {
      return res.status(400).json({ error: 'Course code and title are required.' });
    }

    const normalizedCode = code.trim().toUpperCase();
    const normalizedJoinCode = (
      joinCode && joinCode.trim()
        ? joinCode.trim()
        : `${normalizedCode.replace(/[^A-Z0-9]/g, '')}${Math.floor(10 + Math.random() * 89)}`
    ).toUpperCase();

    const allowedColors = ['indigo', 'emerald', 'violet', 'amber', 'rose', 'sky'];
    const safeColor = allowedColors.includes(accentColor) ? accentColor : 'indigo';

    const existing = await query(
      'SELECT id FROM courses WHERE UPPER(code) = $1 OR UPPER(join_code) = $2',
      [normalizedCode, normalizedJoinCode]
    );

    if (existing.rows.length > 0) {
      return res.status(409).json({ error: 'A course with this code or join code already exists.' });
    }

    const inserted = await query(
      `INSERT INTO courses (code, title, description, semester, join_code, accent_color, professor_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, code, title, description, semester, join_code, accent_color, professor_id, created_at`,
      [
        normalizedCode,
        title.trim(),
        description.trim(),
        semester.trim() || 'Fall 2026',
        normalizedJoinCode,
        safeColor,
        req.user.userId,
      ]
    );

    return res.status(201).json({
      message: `Course ${normalizedCode} created.`,
      course: inserted.rows[0],
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/courses/:courseId?groupId=optional
 * Course detail + all assignments in that course.
 * For students: includes INDIVIDUAL vs GROUP status, leader-only flags, and progress summary.
 */
async function getCourseDetail(req, res, next) {
  try {
    const courseId = Number(req.params.courseId);
    if (!Number.isInteger(courseId) || courseId <= 0) {
      return res.status(400).json({ error: 'Invalid course ID.' });
    }

    const courseRes = await query(
      `SELECT
         c.id,
         c.code,
         c.title,
         c.description,
         c.semester,
         c.join_code,
         c.accent_color,
         c.professor_id,
         u.name AS professor_name,
         (SELECT COUNT(*)::int FROM course_enrollments ce WHERE ce.course_id = c.id) AS student_count
       FROM courses c
       JOIN users u ON u.id = c.professor_id
       WHERE c.id = $1`,
      [courseId]
    );

    if (courseRes.rows.length === 0) {
      return res.status(404).json({ error: 'Course not found.' });
    }

    const course = courseRes.rows[0];

    if (req.user.role === 'STUDENT') {
      const userId = req.user.userId;
      const requestedGroupId = req.query.groupId ? Number(req.query.groupId) : null;

      // Ensure student is enrolled
      const enrollmentCheck = await query(
        'SELECT id FROM course_enrollments WHERE course_id = $1 AND student_id = $2',
        [courseId, userId]
      );
      if (enrollmentCheck.rows.length === 0) {
        return res.status(403).json({ error: 'You are not enrolled in this course.' });
      }

      const { myGroups, activeGroup } = await resolveStudentGroup(userId, requestedGroupId);
      const activeGroupId = activeGroup ? activeGroup.id : null;

      const assignmentsRes = await query(
        `SELECT
           a.id,
           a.course_id,
           a.title,
           a.description,
           a.due_date,
           a.onedrive_link,
           a.submission_type,
           a.assign_to,
           a.created_at,
           u.name AS created_by_name,
           -- Group submission (only matched when submission_type = 'GROUP' and student has an active group)
           gs.id AS group_submission_id,
           gs.status AS group_submission_status,
           gs.confirmed_at AS group_confirmed_at,
           gs.note AS group_submission_note,
           gcu.name AS group_confirmed_by_name,
           -- Individual submission (only matched when submission_type = 'INDIVIDUAL')
           ins.id AS individual_submission_id,
           ins.status AS individual_submission_status,
           ins.confirmed_at AS individual_confirmed_at,
           ins.note AS individual_submission_note,
           -- Per-user acknowledgment table (reflects leader ack across all members)
           sa.acknowledged_at AS user_acknowledged_at,
           acu.name AS user_acknowledged_by_name
         FROM assignments a
         JOIN users u ON u.id = a.created_by
         LEFT JOIN submissions gs
           ON a.submission_type = 'GROUP'
           AND gs.assignment_id = a.id
           AND gs.group_id = $1
         LEFT JOIN users gcu ON gcu.id = gs.confirmed_by
         LEFT JOIN submissions ins
           ON a.submission_type = 'INDIVIDUAL'
           AND ins.assignment_id = a.id
           AND ins.student_user_id = $2
           AND ins.group_id IS NULL
         LEFT JOIN LATERAL (
           SELECT ack.acknowledged_at, ack.acknowledged_by
           FROM submission_acknowledgments ack
           WHERE ack.assignment_id = a.id
             AND ack.user_id = $2
             AND (
               (a.submission_type = 'INDIVIDUAL' AND ack.group_id IS NULL)
               OR (a.submission_type = 'GROUP' AND ack.group_id = $1)
             )
           ORDER BY ack.acknowledged_at DESC
           LIMIT 1
         ) sa ON TRUE
         LEFT JOIN users acu ON acu.id = sa.acknowledged_by
         WHERE a.course_id = $3
           AND (
             a.submission_type = 'INDIVIDUAL'
             OR a.assign_to = 'ALL'
             OR ($1 IS NOT NULL AND EXISTS (
               SELECT 1 FROM assignment_targets at
               WHERE at.assignment_id = a.id AND at.group_id = $1
             ))
           )
         ORDER BY a.due_date ASC`,
        [activeGroupId, userId, courseId]
      );

      const assignments = assignmentsRes.rows.map((row) => {
        const isGroup = row.submission_type === 'GROUP';
        const isAcknowledged = isGroup
          ? Boolean(row.group_submission_id || row.user_acknowledged_at)
          : Boolean(row.individual_submission_id || row.user_acknowledged_at);

        return {
          id: row.id,
          course_id: row.course_id,
          title: row.title,
          description: row.description,
          due_date: row.due_date,
          onedrive_link: row.onedrive_link,
          submission_type: row.submission_type,
          assign_to: row.assign_to,
          created_by_name: row.created_by_name,
          status: isAcknowledged ? 'ACKNOWLEDGED' : 'PENDING',
          submission_status: isAcknowledged ? 'ACKNOWLEDGED' : null,
          confirmed_at: isGroup
            ? row.group_confirmed_at || row.user_acknowledged_at
            : row.individual_confirmed_at || row.user_acknowledged_at,
          confirmed_by_name: isGroup
            ? row.group_confirmed_by_name || row.user_acknowledged_by_name
            : req.user.email,
          acknowledged_by_name: row.user_acknowledged_by_name || row.group_confirmed_by_name || null,
          submission_note: isGroup ? row.group_submission_note : row.individual_submission_note,
          // Explicit UI permission flag for group assignments
          can_acknowledge: isGroup
            ? Boolean(activeGroup && activeGroup.my_role === 'LEADER' && !isAcknowledged)
            : !isAcknowledged,
          requires_leader: isGroup && Boolean(activeGroup) && activeGroup.my_role !== 'LEADER',
          leader_name: isGroup ? activeGroup?.leader_name || null : null,
          needs_group: isGroup && !activeGroup,
        };
      });

      const total = assignments.length;
      const completed = assignments.filter((a) => a.status === 'ACKNOWLEDGED').length;
      const pending = total - completed;
      const progressPercent = total > 0 ? Math.round((completed / total) * 100) : 0;

      return res.status(200).json({
        course,
        myGroups,
        activeGroup,
        assignments,
        summary: {
          total,
          completed,
          pending,
          progressPercent,
        },
      });
    }

    // ADMIN / PROFESSOR view
    const totalGroups = (await query('SELECT COUNT(*)::int AS count FROM groups')).rows[0].count;
    const assignmentsRes = await query(
      `SELECT
         a.id,
         a.course_id,
         a.title,
         a.description,
         a.due_date,
         a.onedrive_link,
         a.submission_type,
         a.assign_to,
         a.created_at,
         a.updated_at,
         COALESCE(
           (
             SELECT json_agg(json_build_object('id', g.id, 'name', g.name) ORDER BY g.name)
             FROM assignment_targets at
             JOIN groups g ON g.id = at.group_id
             WHERE at.assignment_id = a.id
           ),
           '[]'::json
         ) AS target_groups,
         (
           SELECT COUNT(*)::int FROM submissions s WHERE s.assignment_id = a.id
         ) AS submission_count
       FROM assignments a
       WHERE a.course_id = $1
       ORDER BY a.due_date ASC`,
      [courseId]
    );

    const assignments = assignmentsRes.rows.map((a) => {
      const expected =
        a.submission_type === 'INDIVIDUAL'
          ? course.student_count
          : a.assign_to === 'ALL'
          ? totalGroups
          : a.target_groups.length;
      return {
        ...a,
        target_group_ids: a.target_groups.map((g) => g.id),
        expected_count: expected,
        completion_percent:
          expected > 0 ? Math.min(100, Math.round((a.submission_count / expected) * 100)) : 0,
      };
    });

    const enrolledStudentsRes = await query(
      `SELECT u.id, u.name, u.email, u.student_id, ce.enrolled_at
       FROM course_enrollments ce
       JOIN users u ON u.id = ce.student_id
       WHERE ce.course_id = $1
       ORDER BY u.name ASC`,
      [courseId]
    );

    return res.status(200).json({
      course,
      assignments,
      students: enrolledStudentsRes.rows,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getCourses,
  getAvailableCourses,
  enrollInCourse,
  createCourse,
  getCourseDetail,
};
