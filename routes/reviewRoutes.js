const express = require('express');
const pool = require('../config/db');
const { authRequired } = require('../middleware/auth');
const { calculateTrustScore } = require('../utils/scoring');

const router = express.Router();

async function refreshTrust(userId, connection = pool) {
  const [[stats]] = await connection.query(
    `SELECT u.is_verified,TIMESTAMPDIFF(MONTH,u.created_at,NOW()) account_age_months,
     (SELECT COUNT(*) FROM transactions t WHERE (t.buyer_id=u.id OR t.seller_id=u.id) AND t.status='COMPLETED') completed_transactions,
     (SELECT COALESCE(AVG(r.rating),0) FROM reviews r WHERE r.reviewed_user_id=u.id) average_rating,
     (SELECT COUNT(*) FROM reports rp WHERE rp.reported_user_id=u.id AND rp.status='RESOLVED') valid_complaints,
     (SELECT COUNT(*) FROM transactions t WHERE (t.buyer_id=u.id OR t.seller_id=u.id) AND t.status='CANCELLED') cancelled_transactions
     FROM users u WHERE u.id=?`, [userId]
  );
  const score = calculateTrustScore(stats);
  await connection.query('UPDATE users SET trust_score=? WHERE id=?', [score, userId]);
  return score;
}

router.get('/user/:userId', async (req, res, next) => {
  try {
    const [reviews] = await pool.query(
      `SELECT r.*,u.full_name reviewer_name FROM reviews r JOIN users u ON u.id=r.reviewer_id
       WHERE r.reviewed_user_id=? ORDER BY r.created_at DESC`, [req.params.userId]
    );
    res.json({ reviews });
  } catch (error) { next(error); }
});

router.post('/', authRequired, async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    const { transactionId, rating, communicationRating, accuracyRating, reviewText = '' } = req.body;
    const [rows] = await connection.query(
      `SELECT * FROM transactions WHERE id=? AND status='COMPLETED' AND (buyer_id=? OR seller_id=?)`,
      [transactionId, req.user.id, req.user.id]
    );
    const transaction = rows[0];
    if (!transaction) return res.status(400).json({ message: 'Only completed transactions can be reviewed.' });
    const reviewedUserId = req.user.id === transaction.buyer_id ? transaction.seller_id : transaction.buyer_id;
    const numbers = [rating, communicationRating, accuracyRating].map(Number);
    if (numbers.some(n => n < 1 || n > 5)) return res.status(400).json({ message: 'All ratings must be between 1 and 5.' });

    await connection.beginTransaction();
    await connection.query(
      `INSERT INTO reviews (transaction_id,reviewer_id,reviewed_user_id,rating,communication_rating,accuracy_rating,review_text)
       VALUES (?,?,?,?,?,?,?)`,
      [transactionId, req.user.id, reviewedUserId, numbers[0], numbers[1], numbers[2], String(reviewText).slice(0,1000)]
    );
    const score = await refreshTrust(reviewedUserId, connection);
    await connection.query(
      `INSERT INTO notifications (user_id,type,title,message,link_url) VALUES (?,'REVIEW','New review received',?,?)`,
      [reviewedUserId, `${req.user.name} left a ${numbers[0]}-star review. Your trust score is now ${score}.`, '/dashboard.html']
    );
    await connection.commit();
    res.status(201).json({ message: 'Review submitted.', updatedTrustScore: score });
  } catch (error) {
    await connection.rollback();
    if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ message: 'You already reviewed this transaction.' });
    next(error);
  } finally { connection.release(); }
});

module.exports = router;
