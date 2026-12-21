-- Joineazy Task 1: PostgreSQL Schema
-- Safe to run multiple times because of IF NOT EXISTS

-- 1. USERS (Both Students and Admins/Professors)
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  -- Optional for ADMINs, unique for STUDENTs (enforced by partial index below)
  student_id VARCHAR(50),
  password_hash TEXT NOT NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'STUDENT' CHECK (role IN ('STUDENT', 'ADMIN')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Allow multiple NULL student_ids (for admins), while keeping student IDs unique
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_student_id_unique
  ON users (student_id)
  WHERE student_id IS NOT NULL;

-- 2. GROUPS (Created by students)
CREATE TABLE IF NOT EXISTS groups (
  id SERIAL PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  description TEXT DEFAULT '',
  created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. GROUP MEMBERS (Many-to-many join table between groups and users)
CREATE TABLE IF NOT EXISTS group_members (
  id SERIAL PRIMARY KEY,
  group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_in_group VARCHAR(20) NOT NULL DEFAULT 'MEMBER' CHECK (role_in_group IN ('LEADER', 'MEMBER')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Prevents adding the same student to the same group twice
  UNIQUE (group_id, user_id)
);

-- 4. ASSIGNMENTS (Created by Admins/Professors)
CREATE TABLE IF NOT EXISTS assignments (
  id SERIAL PRIMARY KEY,
  title VARCHAR(200) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  due_date TIMESTAMPTZ NOT NULL,
  onedrive_link TEXT NOT NULL,
  -- 'ALL' = visible to every student/group; 'SPECIFIC' = only groups in assignment_targets
  assign_to VARCHAR(20) NOT NULL DEFAULT 'ALL' CHECK (assign_to IN ('ALL', 'SPECIFIC')),
  created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. ASSIGNMENT TARGETS (Used when assign_to = 'SPECIFIC')
CREATE TABLE IF NOT EXISTS assignment_targets (
  id SERIAL PRIMARY KEY,
  assignment_id INTEGER NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  UNIQUE (assignment_id, group_id)
);

-- 6. SUBMISSIONS (Two-step confirmation stored per group + assignment)
CREATE TABLE IF NOT EXISTS submissions (
  id SERIAL PRIMARY KEY,
  assignment_id INTEGER NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  confirmed_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status VARCHAR(20) NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN ('SUBMITTED')),
  note TEXT DEFAULT '',
  confirmed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- One submission record per group per assignment
  UNIQUE (assignment_id, group_id)
);

-- Helpful indexes for faster lookups
CREATE INDEX IF NOT EXISTS idx_group_members_user ON group_members(user_id);
CREATE INDEX IF NOT EXISTS idx_group_members_group ON group_members(group_id);
CREATE INDEX IF NOT EXISTS idx_assignment_targets_group ON assignment_targets(group_id);
CREATE INDEX IF NOT EXISTS idx_submissions_group ON submissions(group_id);
CREATE INDEX IF NOT EXISTS idx_submissions_assignment ON submissions(assignment_id);
