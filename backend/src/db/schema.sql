-- Joineazy Task 2: Enhanced PostgreSQL Schema & Non-Destructive Migrations
-- Safe to run repeatedly on both fresh databases and existing Task 1 databases.

-- 1. USERS (Students and Professors/Admins)
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  student_id VARCHAR(50),
  password_hash TEXT NOT NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'STUDENT' CHECK (role IN ('STUDENT', 'ADMIN')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_student_id_unique
  ON users (student_id)
  WHERE student_id IS NOT NULL;

-- 2. COURSES (New in Task 2: links Professors, Students, Groups, and Assignments)
CREATE TABLE IF NOT EXISTS courses (
  id SERIAL PRIMARY KEY,
  code VARCHAR(30) NOT NULL UNIQUE,
  title VARCHAR(180) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  semester VARCHAR(60) NOT NULL DEFAULT 'Fall 2026',
  join_code VARCHAR(20) NOT NULL UNIQUE,
  accent_color VARCHAR(30) NOT NULL DEFAULT 'indigo',
  professor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. COURSE ENROLLMENTS (Many-to-many: Students <-> Courses)
CREATE TABLE IF NOT EXISTS course_enrollments (
  id SERIAL PRIMARY KEY,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  enrolled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (course_id, student_id)
);

-- 4. GROUPS (Student teams with explicit leader reference)
CREATE TABLE IF NOT EXISTS groups (
  id SERIAL PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  description TEXT DEFAULT '',
  created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  leader_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  course_id INTEGER REFERENCES courses(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Task 2 safe column upgrades on existing groups table
ALTER TABLE groups ADD COLUMN IF NOT EXISTS leader_id INTEGER REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE groups ADD COLUMN IF NOT EXISTS course_id INTEGER REFERENCES courses(id) ON DELETE SET NULL;
UPDATE groups SET leader_id = created_by WHERE leader_id IS NULL;

-- 5. GROUP MEMBERS (Many-to-many join table between groups and users)
CREATE TABLE IF NOT EXISTS group_members (
  id SERIAL PRIMARY KEY,
  group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_in_group VARCHAR(20) NOT NULL DEFAULT 'MEMBER' CHECK (role_in_group IN ('LEADER', 'MEMBER')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (group_id, user_id)
);

-- 6. ASSIGNMENTS (Supports both INDIVIDUAL and GROUP submission types, linked to a course)
CREATE TABLE IF NOT EXISTS assignments (
  id SERIAL PRIMARY KEY,
  course_id INTEGER REFERENCES courses(id) ON DELETE CASCADE,
  title VARCHAR(200) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  due_date TIMESTAMPTZ NOT NULL,
  onedrive_link TEXT NOT NULL,
  submission_type VARCHAR(20) NOT NULL DEFAULT 'GROUP' CHECK (submission_type IN ('INDIVIDUAL', 'GROUP')),
  assign_to VARCHAR(20) NOT NULL DEFAULT 'ALL' CHECK (assign_to IN ('ALL', 'SPECIFIC')),
  created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Task 2 safe column upgrades on existing assignments table
ALTER TABLE assignments ADD COLUMN IF NOT EXISTS course_id INTEGER REFERENCES courses(id) ON DELETE CASCADE;
ALTER TABLE assignments ADD COLUMN IF NOT EXISTS submission_type VARCHAR(20) NOT NULL DEFAULT 'GROUP';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'assignments_submission_type_check'
  ) THEN
    ALTER TABLE assignments
      ADD CONSTRAINT assignments_submission_type_check
      CHECK (submission_type IN ('INDIVIDUAL', 'GROUP'));
  END IF;
END $$;

-- 7. ASSIGNMENT TARGETS (Used when assign_to = 'SPECIFIC')
CREATE TABLE IF NOT EXISTS assignment_targets (
  id SERIAL PRIMARY KEY,
  assignment_id INTEGER NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  UNIQUE (assignment_id, group_id)
);

-- 8. SUBMISSIONS (Supports BOTH Group submissions and Individual submissions)
CREATE TABLE IF NOT EXISTS submissions (
  id SERIAL PRIMARY KEY,
  assignment_id INTEGER NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  group_id INTEGER REFERENCES groups(id) ON DELETE CASCADE,
  student_user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  confirmed_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status VARCHAR(20) NOT NULL DEFAULT 'ACKNOWLEDGED',
  note TEXT DEFAULT '',
  confirmed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  acknowledged_at TIMESTAMPTZ DEFAULT NOW()
);

-- Task 2 safe migration on existing submissions table
ALTER TABLE submissions ALTER COLUMN group_id DROP NOT NULL;
ALTER TABLE submissions ADD COLUMN IF NOT EXISTS student_user_id INTEGER REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE submissions ADD COLUMN IF NOT EXISTS acknowledged_at TIMESTAMPTZ DEFAULT NOW();

-- Drop old Task 1 constraints so both GROUP and INDIVIDUAL uniqueness work cleanly
ALTER TABLE submissions DROP CONSTRAINT IF EXISTS submissions_assignment_id_group_id_key;
ALTER TABLE submissions DROP CONSTRAINT IF EXISTS submissions_status_check;

ALTER TABLE submissions
  ADD CONSTRAINT submissions_status_check
  CHECK (status IN ('PENDING', 'SUBMITTED', 'ACKNOWLEDGED'));

-- Backfill acknowledged_at for existing Task 1 submissions and standardize status
UPDATE submissions SET acknowledged_at = confirmed_at WHERE acknowledged_at IS NULL;
UPDATE submissions SET status = 'ACKNOWLEDGED' WHERE status = 'SUBMITTED';

-- Partial unique indexes guarantee no duplicates for either GROUP or INDIVIDUAL mode
CREATE UNIQUE INDEX IF NOT EXISTS idx_submissions_unique_group
  ON submissions (assignment_id, group_id)
  WHERE group_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_submissions_unique_individual
  ON submissions (assignment_id, student_user_id)
  WHERE student_user_id IS NOT NULL AND group_id IS NULL;

-- 9. SUBMISSION ACKNOWLEDGMENTS (Per-student acknowledgment reflection for both Individual & Group)
-- When a group leader acknowledges a group assignment, rows are inserted for EVERY group member.
CREATE TABLE IF NOT EXISTS submission_acknowledgments (
  id SERIAL PRIMARY KEY,
  submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  assignment_id INTEGER NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  acknowledged_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  group_id INTEGER REFERENCES groups(id) ON DELETE CASCADE,
  acknowledged_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (assignment_id, user_id, group_id)
);

-- Partial unique index for individual acknowledgments (where group_id IS NULL)
CREATE UNIQUE INDEX IF NOT EXISTS idx_ack_unique_individual
  ON submission_acknowledgments (assignment_id, user_id)
  WHERE group_id IS NULL;

-- Helpful indexes for fast dashboard/tracking queries
CREATE INDEX IF NOT EXISTS idx_courses_professor ON courses(professor_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_student ON course_enrollments(student_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_course ON course_enrollments(course_id);
CREATE INDEX IF NOT EXISTS idx_assignments_course ON assignments(course_id);
CREATE INDEX IF NOT EXISTS idx_group_members_user ON group_members(user_id);
CREATE INDEX IF NOT EXISTS idx_group_members_group ON group_members(group_id);
CREATE INDEX IF NOT EXISTS idx_assignment_targets_group ON assignment_targets(group_id);
CREATE INDEX IF NOT EXISTS idx_submissions_group ON submissions(group_id);
CREATE INDEX IF NOT EXISTS idx_submissions_student ON submissions(student_user_id);
CREATE INDEX IF NOT EXISTS idx_submissions_assignment ON submissions(assignment_id);
CREATE INDEX IF NOT EXISTS idx_ack_user ON submission_acknowledgments(user_id);
CREATE INDEX IF NOT EXISTS idx_ack_submission ON submission_acknowledgments(submission_id);
