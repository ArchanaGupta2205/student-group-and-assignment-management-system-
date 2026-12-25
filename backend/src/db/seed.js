require('dotenv').config();
const bcrypt = require('bcryptjs');
const { pool, query } = require('../config/db');

/**
 * Idempotent Task 2 seed script (safe to run multiple times).
 * - Ensures demo Professor (ADMIN) exists
 * - Ensures 3 rich courses exist (DBMS, Full-Stack Web Dev, Cloud & DevOps)
 * - Links any existing unassigned Task 1 assignments to CS301
 * - Adds sample INDIVIDUAL and GROUP assignments across courses
 * - Auto-enrolls all existing students into the seeded courses
 * - Backfills submission_acknowledgments for any pre-existing group submissions
 */
async function seed() {
  try {
    const adminEmail = 'professor@joineazy.edu';
    const adminPassword = 'Password123!';

    let adminId;
    const existingAdmin = await query('SELECT id FROM users WHERE email = $1', [adminEmail]);

    if (existingAdmin.rows.length > 0) {
      adminId = existingAdmin.rows[0].id;
      console.log(`Admin account already exists (${adminEmail}).`);
    } else {
      const hash = await bcrypt.hash(adminPassword, 10);
      const inserted = await query(
        `INSERT INTO users (name, email, student_id, password_hash, role)
         VALUES ($1, $2, NULL, $3, 'ADMIN')
         RETURNING id`,
        ['Prof. Sharma', adminEmail, hash]
      );
      adminId = inserted.rows[0].id;
      console.log(`Created demo Admin: ${adminEmail} / ${adminPassword}`);
    }

    // 1. Seed courses
    const courseDefs = [
      {
        code: 'CS301',
        title: 'Database Management Systems',
        description:
          'Relational modeling, SQL normalization, indexing, ACID transactions, and PostgreSQL administration.',
        semester: 'Fall 2026',
        join_code: 'DBMS26',
        accent_color: 'indigo',
      },
      {
        code: 'CS304',
        title: 'Full-Stack Web Engineering',
        description:
          'React UI architecture, REST APIs with Express, JWT authentication, and responsive Tailwind CSS design.',
        semester: 'Fall 2026',
        join_code: 'WEB304',
        accent_color: 'emerald',
      },
      {
        code: 'CS402',
        title: 'Cloud & Container DevOps',
        description:
          'Docker images, multi-stage builds, Docker Compose networking, Nginx reverse proxying, and CI/CD.',
        semester: 'Fall 2026',
        join_code: 'CLD402',
        accent_color: 'violet',
      },
    ];

    const courseMap = {};
    for (const c of courseDefs) {
      const existing = await query('SELECT id FROM courses WHERE code = $1', [c.code]);
      if (existing.rows.length > 0) {
        courseMap[c.code] = existing.rows[0].id;
      } else {
        const inserted = await query(
          `INSERT INTO courses (code, title, description, semester, join_code, accent_color, professor_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING id`,
          [c.code, c.title, c.description, c.semester, c.join_code, c.accent_color, adminId]
        );
        courseMap[c.code] = inserted.rows[0].id;
        console.log(`Created course: ${c.code} - ${c.title}`);
      }
    }

    // 2. Attach any legacy Task 1 assignments without a course_id to CS301
    await query(
      `UPDATE assignments
       SET course_id = $1
       WHERE course_id IS NULL`,
      [courseMap.CS301]
    );

    // 3. Seed sample assignments (mix of GROUP & INDIVIDUAL) if not already present by title
    const assignmentDefs = [
      {
        course_id: courseMap.CS301,
        title: 'Relational Database Design Report',
        description:
          'Design an ER diagram and normalized PostgreSQL schema for a campus management system. Upload the PDF report to OneDrive before the group leader acknowledges.',
        daysAhead: 5,
        onedrive_link: 'https://onedrive.live.com/?id=sample-db-design',
        submission_type: 'GROUP',
      },
      {
        course_id: courseMap.CS301,
        title: 'SQL Queries & Indexing Worksheet',
        description:
          'Complete the 10 query optimization exercises covering JOINs, partial unique indexes, and EXPLAIN ANALYZE plans. Submit individually.',
        daysAhead: 8,
        onedrive_link: 'https://onedrive.live.com/?id=sample-sql-worksheet',
        submission_type: 'INDIVIDUAL',
      },
      {
        course_id: courseMap.CS304,
        title: 'REST API & JWT Authentication Lab',
        description:
          'Build and document REST endpoints with bcrypt password hashing and role-based JWT middleware. Group leader acknowledges on behalf of the team.',
        daysAhead: 10,
        onedrive_link: 'https://onedrive.live.com/?id=sample-jwt-lab',
        submission_type: 'GROUP',
      },
      {
        course_id: courseMap.CS304,
        title: 'Responsive Auth UI Component Audit',
        description:
          'Build accessible login and registration forms with inline validation, loading states, and error banners. Upload screenshots and repo link.',
        daysAhead: 6,
        onedrive_link: 'https://onedrive.live.com/?id=sample-ui-audit',
        submission_type: 'INDIVIDUAL',
      },
      {
        course_id: courseMap.CS402,
        title: 'Multi-Stage Docker Compose Deployment',
        description:
          'Containerize frontend (Nginx) and backend (Node 22 Alpine) alongside PostgreSQL with healthchecks and named volumes.',
        daysAhead: 14,
        onedrive_link: 'https://onedrive.live.com/?id=sample-docker-project',
        submission_type: 'GROUP',
      },
      {
        course_id: courseMap.CS402,
        title: 'Nginx SPA Routing Configuration Quiz',
        description:
          'Document why try_files prevents 404 errors on nested React Router paths and attach your tested nginx.conf snippet.',
        daysAhead: 12,
        onedrive_link: 'https://onedrive.live.com/?id=sample-nginx-quiz',
        submission_type: 'INDIVIDUAL',
      },
    ];

    for (const a of assignmentDefs) {
      const existing = await query('SELECT id FROM assignments WHERE title = $1', [a.title]);
      if (existing.rows.length === 0) {
        await query(
          `INSERT INTO assignments (course_id, title, description, due_date, onedrive_link, submission_type, assign_to, created_by)
           VALUES ($1, $2, $3, NOW() + ($4 || ' days')::interval, $5, $6, 'ALL', $7)`,
          [
            a.course_id,
            a.title,
            a.description,
            String(a.daysAhead),
            a.onedrive_link,
            a.submission_type,
            adminId,
          ]
        );
        console.log(`Created ${a.submission_type} assignment: ${a.title}`);
      }
    }

    // 4. Auto-enroll every existing student in all seeded courses
    const students = await query("SELECT id FROM users WHERE role = 'STUDENT'");
    for (const s of students.rows) {
      for (const courseId of Object.values(courseMap)) {
        await query(
          `INSERT INTO course_enrollments (course_id, student_id)
           VALUES ($1, $2)
           ON CONFLICT (course_id, student_id) DO NOTHING`,
          [courseId, s.id]
        );
      }
    }

    // 5. Backfill submission_acknowledgments for any pre-existing group submissions
    const groupSubmissions = await query(
      `SELECT id, assignment_id, group_id, confirmed_by, acknowledged_at
       FROM submissions
       WHERE group_id IS NOT NULL`
    );

    for (const sub of groupSubmissions.rows) {
      const members = await query(
        'SELECT user_id FROM group_members WHERE group_id = $1',
        [sub.group_id]
      );
      for (const m of members.rows) {
        await query(
          `INSERT INTO submission_acknowledgments
             (submission_id, assignment_id, user_id, acknowledged_by, group_id, acknowledged_at)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (assignment_id, user_id, group_id) DO NOTHING`,
          [sub.id, sub.assignment_id, m.user_id, sub.confirmed_by, sub.group_id, sub.acknowledged_at]
        );
      }
    }

    console.log('Task 2 seed completed successfully.');
  } catch (err) {
    console.error('Seed failed:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

seed();
