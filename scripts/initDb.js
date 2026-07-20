require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');

async function main() {
  const database = process.env.DB_NAME || 'reloop_db';
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    multipleStatements: true
  });

  await connection.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await connection.query(`USE \`${database}\``);

  const schema = fs.readFileSync(path.join(__dirname, '..', 'sql', 'schema.sql'), 'utf8');
  const seed = fs.readFileSync(path.join(__dirname, '..', 'sql', 'seed.sql'), 'utf8');
  await connection.query(schema);
  await connection.query(seed);

  const adminEmail = process.env.ADMIN_EMAIL || 'admin@reloop.local';
  const adminPassword = process.env.ADMIN_PASSWORD || 'Admin@123';
  const adminName = process.env.ADMIN_NAME || 'ReLoop Administrator';
  const hash = await bcrypt.hash(adminPassword, 12);
  await connection.query(
    `INSERT INTO users (full_name, email, password_hash, role, is_verified, trust_score)
     VALUES (?, ?, ?, 'ADMIN', TRUE, 100)
     ON DUPLICATE KEY UPDATE full_name=VALUES(full_name), password_hash=VALUES(password_hash), role='ADMIN', is_verified=TRUE, status='ACTIVE'`,
    [adminName, adminEmail.toLowerCase(), hash]
  );

  console.log(`Database '${database}' initialized successfully.`);
  console.log(`Admin login: ${adminEmail} / ${adminPassword}`);
  await connection.end();
}

main().catch((error) => {
  console.error('Database setup failed:', error.message);
  process.exit(1);
});
