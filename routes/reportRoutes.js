const express = require('express');
const pool = require('../config/db');
const { authRequired } = require('../middleware/auth');

const router = express.Router();
router.use(authRequired);

router.post('/', async (req, res, next) => {
  try {
    const { reportedUserId, productId, reason, details } = req.body;
    const allowedReasons = ['FAKE_PRODUCT','MISLEADING_DESCRIPTION','DUPLICATE_LISTING','PROHIBITED_ITEM','ABUSIVE_MESSAGE','FRAUD','PAYMENT_ISSUE','CONDITION_MISMATCH','OTHER'];
    if (!allowedReasons.includes(reason) || !details || details.trim().length < 10) {
      return res.status(400).json({ message: 'Select a reason and provide at least 10 characters of detail.' });
    }
    const [result] = await pool.query(
      'INSERT INTO reports (reporter_id,reported_user_id,product_id,reason,details) VALUES (?,?,?,?,?)',
      [req.user.id, reportedUserId || null, productId || null, reason, details.trim()]
    );
    res.status(201).json({ message: 'Report submitted for administrator review.', reportId: result.insertId });
  } catch (error) { next(error); }
});

module.exports = router;
