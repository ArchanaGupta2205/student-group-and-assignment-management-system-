const jwt = require('jsonwebtoken');

/**
 * Verifies the JWT from the Authorization header ("Bearer <token>").
 * If valid, attaches decoded payload ({ userId, role, email }) to req.user.
 */
function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'Authentication required. Please log in.',
    });
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded;
    return next();
  } catch (err) {
    return res.status(401).json({
      error: 'Invalid or expired token. Please log in again.',
    });
  }
}

/**
 * Checks whether the logged-in user has one of the allowed roles.
 * Returns 403 Forbidden if authenticated but lacking permission.
 */
function authorize(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: 'Access denied. You do not have permission for this action.',
      });
    }

    return next();
  };
}

module.exports = {
  authenticate,
  authorize,
};
