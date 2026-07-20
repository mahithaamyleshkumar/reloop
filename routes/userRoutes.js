const express = require('express');
const bcrypt = require('bcryptjs');
const pool = require('../config/db');
const { authRequired } = require('../middleware/auth');
const { calculateTrustScore } = require('../utils/scoring');

const router = express.Router();
router.use(authRequired);

router.get('/dashboard', async (req, res, next) => {
  try {
    const userId = req.user.id;
    const [[stats]] = await pool.query(
      `SELECT
        (SELECT COUNT(*) FROM products WHERE seller_id = ?) AS products_listed,
        (SELECT COUNT(*) FROM products WHERE seller_id = ? AND status IN ('SOLD','EXCHANGED')) AS products_completed,
        (SELECT COUNT(*) FROM wishlists WHERE user_id = ?) AS wishlist_count,
        (SELECT COUNT(*) FROM purchase_requests WHERE buyer_id = ? OR product_id IN (SELECT id FROM products WHERE seller_id = ?)) AS purchase_requests,
        (SELECT COUNT(*) FROM exchange_requests WHERE requester_id = ? OR requested_product_id IN (SELECT id FROM products WHERE seller_id = ?)) AS exchange_requests,
        (SELECT COUNT(*) FROM transactions WHERE buyer_id = ? OR seller_id = ?) AS transactions,
        (SELECT COUNT(*) FROM notifications WHERE user_id = ? AND is_read = FALSE) AS unread_notifications`,
      [userId, userId, userId, userId, userId, userId, userId, userId, userId, userId]
    );
    const [products] = await pool.query(
      `SELECT p.*, c.name AS category_name,
       (SELECT image_url FROM product_images WHERE product_id=p.id ORDER BY sort_order,id LIMIT 1) AS image_url
       FROM products p JOIN categories c ON c.id=p.category_id WHERE p.seller_id=? ORDER BY p.created_at DESC`,
      [userId]
    );
    res.json({ stats, products });
  } catch (error) { next(error); }
});

router.put('/profile', async (req, res, next) => {
  try {
    const { fullName, phone, city, college, avatarUrl } = req.body;
    if (!fullName || fullName.trim().length < 2) return res.status(400).json({ message: 'A valid full name is required.' });
    await pool.query(
      'UPDATE users SET full_name=?, phone=?, city=?, college=?, avatar_url=? WHERE id=?',
      [fullName.trim(), phone || null, city || null, college || null, avatarUrl || null, req.user.id]
    );
    res.json({ message: 'Profile updated.' });
  } catch (error) { next(error); }
});

router.put('/password', async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!newPassword || newPassword.length < 8 || !/[A-Z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      return res.status(400).json({ message: 'New password must have at least 8 characters, one capital letter and one number.' });
    }
    const [rows] = await pool.query('SELECT password_hash FROM users WHERE id=?', [req.user.id]);
    if (!rows.length || !(await bcrypt.compare(currentPassword || '', rows[0].password_hash))) {
      return res.status(400).json({ message: 'Current password is incorrect.' });
    }
    const hash = await bcrypt.hash(newPassword, 12);
    await pool.query('UPDATE users SET password_hash=? WHERE id=?', [hash, req.user.id]);
    res.json({ message: 'Password changed successfully.' });
  } catch (error) { next(error); }
});

router.post('/refresh-trust-score', async (req, res, next) => {
  try {
    const userId = req.user.id;
    const [[stats]] = await pool.query(
      `SELECT u.is_verified,
        TIMESTAMPDIFF(MONTH, u.created_at, NOW()) AS account_age_months,
        (SELECT COUNT(*) FROM transactions t WHERE (t.buyer_id=u.id OR t.seller_id=u.id) AND t.status='COMPLETED') AS completed_transactions,
        (SELECT COALESCE(AVG(r.rating),0) FROM reviews r WHERE r.reviewed_user_id=u.id) AS average_rating,
        (SELECT COUNT(*) FROM reports rp WHERE rp.reported_user_id=u.id AND rp.status='RESOLVED') AS valid_complaints,
        (SELECT COUNT(*) FROM transactions t WHERE (t.buyer_id=u.id OR t.seller_id=u.id) AND t.status='CANCELLED') AS cancelled_transactions
       FROM users u WHERE u.id=?`,
      [userId]
    );
    const score = calculateTrustScore(stats);
    await pool.query('UPDATE users SET trust_score=? WHERE id=?', [score, userId]);
    res.json({ message: 'Trust score refreshed.', trustScore: score });
  } catch (error) { next(error); }
});

module.exports = router;
