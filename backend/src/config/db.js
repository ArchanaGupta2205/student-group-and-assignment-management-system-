const { Pool } = require('pg');

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  console.warn('WARNING: DATABASE_URL is not set in environment variables.');
}

// Cloud PostgreSQL (Neon / Supabase / Render) requires SSL in production.
// Local Docker Postgres usually does NOT use SSL, so we toggle it automatically.
const isLocalDb =
  connectionString &&
  (connectionString.includes('localhost') ||
    connectionString.includes('127.0.0.1') ||
    connectionString.includes('@db:'));

const pool = new Pool({
  connectionString,
  ssl: isLocalDb ? false : { rejectUnauthorized: false },
});

pool.on('error', (err) => {
  console.error('Unexpected PostgreSQL pool error:', err);
});

/**
 * Helper to run parameterized SQL queries safely (prevents SQL injection).
 * Example: query('SELECT * FROM users WHERE email = $1', [email])
 */
const query = (text, params) => pool.query(text, params);

module.exports = {
  pool,
  query,
};
