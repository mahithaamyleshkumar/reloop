const express = require('express');
const crypto = require('crypto');
const pool = require('../config/db');
const { authRequired } = require('../middleware/auth');
const { calculateCompatibility } = require('../utils/scoring');

const router = express.Router();
router.use(authRequired);

function handoverCode() {
  return `RL-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

router.post('/', async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    const { requestedProductId, offeredProductId, additionalAmount = 0, message = '' } = req.body;
    const [requestedRows] = await connection.query(
      `SELECT p.*, u.id seller_id FROM products p JOIN users u ON u.id=p.seller_id
       WHERE p.id=? AND p.status='AVAILABLE' AND p.listing_type IN ('EXCHANGE','BOTH')`,
      [requestedProductId]
    );
    const [offeredRows] = await connection.query(
      `SELECT * FROM products WHERE id=? AND seller_id=? AND status='AVAILABLE'`,
      [offeredProductId, req.user.id]
    );
    if (!requestedRows.length) return res.status(400).json({ message: 'The requested product is not available for exchange.' });
    if (!offeredRows.length) return res.status(400).json({ message: 'Select one of your available products.' });
    if (requestedRows[0].seller_id === req.user.id) return res.status(400).json({ message: 'You cannot exchange with your own product.' });

    const score = calculateCompatibility(requestedRows[0], offeredRows[0], additionalAmount);
    await connection.beginTransaction();
    const [result] = await connection.query(
      `INSERT INTO exchange_requests
       (requested_product_id, requester_id, offered_product_id, additional_amount, message, compatibility_score, expiry_date)
       VALUES (?,?,?,?,?,?,DATE_ADD(NOW(), INTERVAL 7 DAY))`,
      [requestedProductId, req.user.id, offeredProductId, Number(additionalAmount), String(message).slice(0,500), score]
    );
    await connection.query(
      `INSERT INTO exchange_history (exchange_request_id,action_by,action_type,offered_product_id,additional_amount,note)
       VALUES (?,?,'CREATED',?,?,?)`,
      [result.insertId, req.user.id, offeredProductId, Number(additionalAmount), String(message).slice(0,500)]
    );
    await connection.query(
      `INSERT INTO notifications (user_id,type,title,message,link_url)
       VALUES (?,'EXCHANGE','New exchange offer',?,?)`,
      [requestedRows[0].seller_id, `${req.user.name} sent an exchange offer with a ${score}% compatibility score.`, `/dashboard.html#exchanges`]
    );
    await connection.commit();
    res.status(201).json({ message: 'Exchange offer sent.', exchangeRequestId: result.insertId, compatibilityScore: score });
  } catch (error) {
    await connection.rollback();
    next(error);
  } finally { connection.release(); }
});

router.get('/mine', async (req, res, next) => {
  try {
    const [outgoing] = await pool.query(
      `SELECT er.*, rp.name requested_product_name, op.name offered_product_name,
       ru.full_name requested_owner_name,
       (SELECT image_url FROM product_images WHERE product_id=rp.id ORDER BY sort_order,id LIMIT 1) requested_image,
       (SELECT image_url FROM product_images WHERE product_id=op.id ORDER BY sort_order,id LIMIT 1) offered_image
       FROM exchange_requests er
       JOIN products rp ON rp.id=er.requested_product_id
       JOIN products op ON op.id=er.offered_product_id
       JOIN users ru ON ru.id=rp.seller_id
       WHERE er.requester_id=? ORDER BY er.created_at DESC`,
      [req.user.id]
    );
    const [incoming] = await pool.query(
      `SELECT er.*, rp.name requested_product_name, op.name offered_product_name,
       requester.full_name requester_name,
       (SELECT image_url FROM product_images WHERE product_id=rp.id ORDER BY sort_order,id LIMIT 1) requested_image,
       (SELECT image_url FROM product_images WHERE product_id=op.id ORDER BY sort_order,id LIMIT 1) offered_image
       FROM exchange_requests er
       JOIN products rp ON rp.id=er.requested_product_id
       JOIN products op ON op.id=er.offered_product_id
       JOIN users requester ON requester.id=er.requester_id
       WHERE rp.seller_id=? ORDER BY er.created_at DESC`,
      [req.user.id]
    );
    res.json({ outgoing, incoming });
  } catch (error) { next(error); }
});

router.get('/:id/history', async (req, res, next) => {
  try {
    const [allowed] = await pool.query(
      `SELECT er.id FROM exchange_requests er JOIN products p ON p.id=er.requested_product_id
       WHERE er.id=? AND (er.requester_id=? OR p.seller_id=?)`,
      [req.params.id, req.user.id, req.user.id]
    );
    if (!allowed.length) return res.status(403).json({ message: 'Access denied.' });
    const [history] = await pool.query(
      `SELECT eh.*,u.full_name action_by_name,p.name offered_product_name
       FROM exchange_history eh JOIN users u ON u.id=eh.action_by
       LEFT JOIN products p ON p.id=eh.offered_product_id
       WHERE eh.exchange_request_id=? ORDER BY eh.created_at`,
      [req.params.id]
    );
    res.json({ history });
  } catch (error) { next(error); }
});

router.post('/:id/counter', async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    const [rows] = await connection.query(
      `SELECT er.*,rp.seller_id,op.category_id offered_category,rp.category_id requested_category,
       rp.asking_price requested_price,op.asking_price offered_price,rp.product_condition requested_condition,
       op.product_condition offered_condition,rp.city requested_city,op.city offered_city
       FROM exchange_requests er JOIN products rp ON rp.id=er.requested_product_id JOIN products op ON op.id=er.offered_product_id
       WHERE er.id=?`,
      [req.params.id]
    );
    const offer = rows[0];
    if (!offer || offer.seller_id !== req.user.id || !['PENDING','COUNTERED'].includes(offer.status)) {
      return res.status(403).json({ message: 'This offer cannot be countered.' });
    }
    const additionalAmount = Number(req.body.additionalAmount ?? offer.additional_amount);
    const requested = { asking_price: offer.requested_price, category_id: offer.requested_category, product_condition: offer.requested_condition, city: offer.requested_city };
    const offered = { asking_price: offer.offered_price, category_id: offer.offered_category, product_condition: offer.offered_condition, city: offer.offered_city };
    const score = calculateCompatibility(requested, offered, additionalAmount);
    await connection.beginTransaction();
    await connection.query(
      `UPDATE exchange_requests SET additional_amount=?,message=?,compatibility_score=?,status='COUNTERED',expiry_date=DATE_ADD(NOW(),INTERVAL 5 DAY) WHERE id=?`,
      [additionalAmount, String(req.body.message || '').slice(0,500), score, req.params.id]
    );
    await connection.query(
      `INSERT INTO exchange_history (exchange_request_id,action_by,action_type,offered_product_id,additional_amount,note)
       VALUES (?,?,'COUNTERED',?,?,?)`,
      [req.params.id, req.user.id, offer.offered_product_id, additionalAmount, String(req.body.message || '').slice(0,500)]
    );
    await connection.query(
      `INSERT INTO notifications (user_id,type,title,message,link_url) VALUES (?,'EXCHANGE','Counter-offer received',?,?)`,
      [offer.requester_id, `A seller sent a counter-offer. Updated match score: ${score}%.`, '/dashboard.html#exchanges']
    );
    await connection.commit();
    res.json({ message: 'Counter-offer sent.', compatibilityScore: score });
  } catch (error) {
    await connection.rollback();
    next(error);
  } finally { connection.release(); }
});

router.patch('/:id/status', async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    const action = String(req.body.status || '').toUpperCase();
    if (!['ACCEPTED','REJECTED','CANCELLED'].includes(action)) return res.status(400).json({ message: 'Invalid status.' });
    await connection.beginTransaction();
    const [rows] = await connection.query(
      `SELECT er.*,rp.seller_id,rp.name requested_name,op.name offered_name
       FROM exchange_requests er JOIN products rp ON rp.id=er.requested_product_id JOIN products op ON op.id=er.offered_product_id
       WHERE er.id=? FOR UPDATE`,
      [req.params.id]
    );
    const offer = rows[0];
    if (!offer || !['PENDING','COUNTERED'].includes(offer.status)) { await connection.rollback(); return res.status(400).json({ message: 'Offer is no longer active.' }); }
    const sellerAction = ['ACCEPTED','REJECTED'].includes(action) && offer.seller_id === req.user.id;
    const requesterCancel = action === 'CANCELLED' && offer.requester_id === req.user.id;
    if (!sellerAction && !requesterCancel) { await connection.rollback(); return res.status(403).json({ message: 'You cannot perform this action.' }); }

    await connection.query('UPDATE exchange_requests SET status=? WHERE id=?', [action, req.params.id]);
    await connection.query(
      `INSERT INTO exchange_history (exchange_request_id,action_by,action_type,offered_product_id,additional_amount,note)
       VALUES (?,?,?,?,?,?)`,
      [req.params.id, req.user.id, action, offer.offered_product_id, offer.additional_amount, req.body.note || null]
    );

    let transactionId = null;
    if (action === 'ACCEPTED') {
      const [tx] = await connection.query(
        `INSERT INTO transactions (product_id,buyer_id,seller_id,exchange_request_id,transaction_type,final_amount,payment_method,payment_status,status,handover_code)
         VALUES (?,?,?,?,'EXCHANGE',?,'NOT_APPLICABLE','NOT_REQUIRED','HANDOVER_PENDING',?)`,
        [offer.requested_product_id, offer.requester_id, offer.seller_id, offer.id, offer.additional_amount, handoverCode()]
      );
      transactionId = tx.insertId;
      await connection.query("UPDATE products SET status='RESERVED',reservation_until=DATE_ADD(NOW(),INTERVAL 48 HOUR) WHERE id IN (?,?)", [offer.requested_product_id, offer.offered_product_id]);
    }
    const targetUser = offer.requester_id;
    await connection.query(
      `INSERT INTO notifications (user_id,type,title,message,link_url) VALUES (?,'EXCHANGE',?,?,?)`,
      [targetUser, `Exchange offer ${action.toLowerCase()}`, `Your offer for ${offer.requested_name} was ${action.toLowerCase()}.`, '/dashboard.html#transactions']
    );
    await connection.commit();
    res.json({ message: `Exchange offer ${action.toLowerCase()}.`, transactionId });
  } catch (error) {
    await connection.rollback();
    next(error);
  } finally { connection.release(); }
});

module.exports = router;
