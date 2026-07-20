const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { body, validationResult } = require('express-validator');
const pool = require('../config/db');
const { authRequired } = require('../middleware/auth');

const router = express.Router();

function setSession(res, user) {
  const token = jwt.sign(
    { id: user.id, name: user.full_name, email: user.email, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: '7d' }
  );
  res.cookie('token', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000
  });
}

router.post('/register', [
  body('fullName').trim().isLength({ min: 2, max: 100 }),
  body('email').isEmail().normalizeEmail(),
  body('password').isLength({ min: 8 }).matches(/[A-Z]/).matches(/[0-9]/),
  body('phone').optional({ checkFalsy: true }).isLength({ max: 20 }),
  body('city').optional({ checkFalsy: true }).isLength({ max: 100 }),
  body('college').optional({ checkFalsy: true }).isLength({ max: 160 })
], async (req, res, next) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ message: 'Please check the registration details.', errors: errors.array() });

    const { fullName, email, password, phone, city, college } = req.body;
    const [existing] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);
    if (existing.length) return res.status(409).json({ message: 'An account already exists with this email.' });

    const passwordHash = await bcrypt.hash(password, 12);
    const [result] = await pool.query(
      `INSERT INTO users (full_name, email, password_hash, phone, city, college)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [fullName, email, passwordHash, phone || null, city || null, college || null]
    );
    const user = { id: result.insertId, full_name: fullName, email, role: 'USER' };
    setSession(res, user);
    res.status(201).json({ message: 'Welcome to ReLoop!', user: { id: user.id, fullName, email, role: 'USER' } });
  } catch (error) {
    next(error);
  }
});

router.post('/login', [body('email').isEmail().normalizeEmail(), body('password').notEmpty()], async (req, res, next) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ message: 'Enter a valid email and password.' });

    const [rows] = await pool.query('SELECT * FROM users WHERE email = ?', [req.body.email]);
    const user = rows[0];
    if (!user || !(await bcrypt.compare(req.body.password, user.password_hash))) {
      return res.status(401).json({ message: 'Incorrect email or password.' });
    }
    if (user.status !== 'ACTIVE') return res.status(403).json({ message: `This account is ${user.status.toLowerCase()}.` });

    setSession(res, user);
    res.json({ message: 'Login successful.', user: { id: user.id, fullName: user.full_name, email: user.email, role: user.role } });
  } catch (error) {
    next(error);
  }
});


router.post('/forgot-password', [body('email').isEmail().normalizeEmail()], async (req, res, next) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ message: 'Enter a valid email address.' });
    const [users] = await pool.query("SELECT id FROM users WHERE email=? AND status='ACTIVE'", [req.body.email]);
    let demoResetLink = null;
    if (users.length) {
      const token = crypto.randomBytes(32).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
      await pool.query('DELETE FROM password_reset_tokens WHERE user_id=? OR expires_at<NOW()', [users[0].id]);
      await pool.query(
        'INSERT INTO password_reset_tokens (user_id,token_hash,expires_at) VALUES (?,?,DATE_ADD(NOW(),INTERVAL 30 MINUTE))',
        [users[0].id, tokenHash]
      );
      demoResetLink = `/forgot-password.html?token=${token}`;
    }
    res.json({
      message: 'If an active account exists, a reset link has been created.',
      demoResetLink,
      demoNotice: 'For this academic demo, the reset link is displayed on-screen instead of being emailed.'
    });
  } catch (error) { next(error); }
});

router.post('/reset-password', [
  body('token').isLength({ min: 20 }),
  body('newPassword').isLength({ min: 8 }).matches(/[A-Z]/).matches(/[0-9]/)
], async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ message: 'Use a valid reset token and a stronger password.' });
    const tokenHash = crypto.createHash('sha256').update(req.body.token).digest('hex');
    await connection.beginTransaction();
    const [tokens] = await connection.query(
      'SELECT * FROM password_reset_tokens WHERE token_hash=? AND used_at IS NULL AND expires_at>NOW() FOR UPDATE',
      [tokenHash]
    );
    if (!tokens.length) {
      await connection.rollback();
      return res.status(400).json({ message: 'The reset link is invalid or has expired.' });
    }
    const passwordHash = await bcrypt.hash(req.body.newPassword, 12);
    await connection.query('UPDATE users SET password_hash=? WHERE id=?', [passwordHash, tokens[0].user_id]);
    await connection.query('UPDATE password_reset_tokens SET used_at=NOW() WHERE id=?', [tokens[0].id]);
    await connection.commit();
    res.json({ message: 'Password reset successfully. You can now log in.' });
  } catch (error) {
    await connection.rollback();
    next(error);
  } finally { connection.release(); }
});

router.post('/logout', (_req, res) => {
  res.clearCookie('token');
  res.json({ message: 'Logged out successfully.' });
});

router.get('/me', authRequired, async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT id, full_name, email, phone, avatar_url, city, college, role, is_verified, trust_score, status, created_at
       FROM users WHERE id = ?`,
      [req.user.id]
    );
    if (!rows.length) return res.status(404).json({ message: 'User not found.' });
    res.json({ user: rows[0] });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
