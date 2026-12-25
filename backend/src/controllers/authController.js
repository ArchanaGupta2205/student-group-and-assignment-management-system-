const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { pool, query } = require('../config/db');

function signToken(user) {
  return jwt.sign(
    {
      userId: user.id,
      role: user.role,
      email: user.email,
    },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
}

function getRedirectPath(role) {
  return role === 'ADMIN' ? '/admin' : '/student';
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * POST /api/auth/register
 * Public registration creates STUDENT accounts only and auto-enrolls them
 * into all active courses so their dashboard is immediately ready.
 */
async function register(req, res, next) {
  const { name, email, studentId, password } = req.body;

  if (!name || !name.trim() || name.trim().length < 2) {
    return res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
  }

  if (!email || !EMAIL_REGEX.test(email.trim())) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  if (!studentId || studentId.trim().length < 3) {
    return res.status(400).json({ error: 'Please enter a valid Student ID (at least 3 characters).' });
  }

  if (!password || password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
  }

  const normalizedEmail = email.trim().toLowerCase();
  const normalizedStudentId = studentId.trim().toUpperCase();

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const existing = await client.query(
      'SELECT id, email, student_id FROM users WHERE email = $1 OR student_id = $2',
      [normalizedEmail, normalizedStudentId]
    );

    if (existing.rows.length > 0) {
      await client.query('ROLLBACK');
      const match = existing.rows[0];
      const field = match.email === normalizedEmail ? 'email address' : 'student ID';
      return res.status(409).json({
        error: `An account with this ${field} already exists.`,
      });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const result = await client.query(
      `INSERT INTO users (name, email, student_id, password_hash, role)
       VALUES ($1, $2, $3, $4, 'STUDENT')
       RETURNING id, name, email, student_id, role, created_at`,
      [name.trim(), normalizedEmail, normalizedStudentId, passwordHash]
    );

    const user = result.rows[0];

    // Auto-enroll new students in all available courses for a smooth onboarding flow
    await client.query(
      `INSERT INTO course_enrollments (course_id, student_id)
       SELECT id, $1 FROM courses
       ON CONFLICT (course_id, student_id) DO NOTHING`,
      [user.id]
    );

    await client.query('COMMIT');

    const token = signToken(user);

    return res.status(201).json({
      message: 'Student account created successfully.',
      token,
      user,
      redirectTo: getRedirectPath(user.role),
    });
  } catch (err) {
    await client.query('ROLLBACK');
    return next(err);
  } finally {
    client.release();
  }
}

/**
 * POST /api/auth/login
 * Authenticates Student or Admin (Professor) and returns JWT + role-based redirect path.
 */
async function login(req, res, next) {
  try {
    const { email, password } = req.body;

    if (!email || !EMAIL_REGEX.test(email.trim())) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }

    if (!password) {
      return res.status(400).json({ error: 'Password is required.' });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const result = await query(
      `SELECT id, name, email, student_id, password_hash, role, created_at
       FROM users
       WHERE email = $1`,
      [normalizedEmail]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const user = result.rows[0];
    const isPasswordValid = await bcrypt.compare(password, user.password_hash);

    if (!isPasswordValid) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = signToken(user);
    const { password_hash: _removed, ...safeUser } = user;

    return res.status(200).json({
      message: 'Login successful.',
      token,
      user: safeUser,
      redirectTo: getRedirectPath(safeUser.role),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/auth/me
 */
async function getMe(req, res, next) {
  try {
    const result = await query(
      `SELECT id, name, email, student_id, role, created_at
       FROM users
       WHERE id = $1`,
      [req.user.userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const user = result.rows[0];
    return res.status(200).json({
      user,
      redirectTo: getRedirectPath(user.role),
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  register,
  login,
  getMe,
};
