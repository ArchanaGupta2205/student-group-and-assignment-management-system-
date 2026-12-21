require('dotenv').config();
const bcrypt = require('bcryptjs');
const { pool, query } = require('../config/db');

/**
 * Idempotent seed script (safe to run multiple times).
 * Creates a demo Professor (ADMIN) account and 2 sample assignments so you
 * can test the Student Role immediately.
 */
async function seed() {
  try {
    const adminEmail = 'professor@joineazy.edu';
    const adminPassword = 'Password123!';

    let adminId;
    const existingAdmin = await query(
      'SELECT id FROM users WHERE email = $1',
      [adminEmail]
    );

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

    const existingAssignments = await query(
      'SELECT COUNT(*)::int AS count FROM assignments'
    );

    if (existingAssignments.rows[0].count === 0) {
      await query(
        `INSERT INTO assignments (title, description, due_date, onedrive_link, assign_to, created_by)
         VALUES
           (
             'Relational Database Design Report',
             'Design an ER diagram and normalized PostgreSQL schema for a campus management system. Upload the PDF report to the shared OneDrive folder before confirming here.',
             NOW() + INTERVAL '5 days',
             'https://onedrive.live.com/?id=sample-db-design',
             'ALL',
             $1
           ),
           (
             'REST API & JWT Authentication Lab',
             'Build and document REST endpoints with bcrypt password hashing and role-based JWT middleware. Submit your Postman collection and walkthrough video link to OneDrive.',
             NOW() + INTERVAL '10 days',
             'https://onedrive.live.com/?id=sample-jwt-lab',
             'ALL',
             $1
           )`,
        [adminId]
      );
      console.log('Inserted 2 sample assignments.');
    } else {
      console.log('Assignments already exist; skipping sample inserts.');
    }

    console.log('Seed completed successfully.');
  } catch (err) {
    console.error('Seed failed:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

seed();
