const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { query } = require('../config/db');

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

/**
 * POST /api/auth/register
 * Public registration creates STUDENT accounts only (for security,
 * clients cannot self-assign the ADMIN role).
 */
async function register(req, res, next) {
  try {
    const { name, email, studentId, password } = req.body;

    if (!name || !email || !studentId || !password) {
      return res.status(400).json({
        error: 'Name, email, studentId, and password are required.',
      });
    }

    if (password.length < 6) {
      return res.status(400).json({
        error: 'Password must be at least 6 characters long.',
      });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const normalizedStudentId = studentId.trim().toUpperCase();

    // Check duplicates explicitly to give a clear error message
    const existing = await query(
      'SELECT id, email, student_id FROM users WHERE email = $1 OR student_id = $2',
      [normalizedEmail, normalizedStudentId]
    );

    if (existing.rows.length > 0) {
      const match = existing.rows[0];
      const field = match.email === normalizedEmail ? 'email' : 'student ID';
      return res.status(409).json({
        error: `An account with this ${field} already exists.`,
      });
    }

    // Never store plain-text passwords! 10 salt rounds is a good standard balance.
    const passwordHash = await bcrypt.hash(password, 10);

    const result = await query(
      `INSERT INTO users (name, email, student_id, password_hash, role)
       VALUES ($1, $2, $3, $4, 'STUDENT')
       RETURNING id, name, email, student_id, role, created_at`,
      [name.trim(), normalizedEmail, normalizedStudentId, passwordHash]
    );

    const user = result.rows[0];
    const token = signToken(user);

    return res.status(201).json({
      message: 'Student account registered successfully.',
      token,
      user,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/auth/login
 * Authenticates either a Student or Admin and returns a signed JWT.
 */
async function login(req, res, next) {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        error: 'Email and password are required.',
      });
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

    // Strip password_hash before sending user object to frontend
    const { password_hash: _removed, ...safeUser } = user;

    return res.status(200).json({
      message: 'Login successful.',
      token,
      user: safeUser,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/auth/me
 * Protected route returning the currently logged-in user's profile.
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

    return res.status(200).json({ user: result.rows[0] });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  register,
  login,
  getMe,
};
