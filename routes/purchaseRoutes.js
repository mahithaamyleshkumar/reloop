const express = require('express');
const crypto = require('crypto');
const pool = require('../config/db');
const { authRequired } = require('../middleware/auth');

const router = express.Router();
router.use(authRequired);
const makeCode = () => `RL-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

router.post('/', async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    const { productId, offeredPrice, message = '' } = req.body;
    const [rows] = await connection.query(
      `SELECT p.*,u.full_name seller_name FROM products p JOIN users u ON u.id=p.seller_id
       WHERE p.id=? AND p.status='AVAILABLE' AND p.listing_type IN ('SELL','BOTH')`,
      [productId]
    );
    const product = rows[0];
    if (!product) return res.status(400).json({ message: 'Product is not available for purchase.' });
    if (product.seller_id === req.user.id) return res.status(400).json({ message: 'You cannot purchase your own product.' });

    await connection.beginTransaction();
    const [result] = await connection.query(
      `INSERT INTO purchase_requests (product_id,buyer_id,offered_price,message,expires_at)
       VALUES (?,?,?,?,DATE_ADD(NOW(),INTERVAL 5 DAY))`,
      [productId, req.user.id, Number(offeredPrice || product.asking_price), String(message).slice(0,500)]
    );
    await connection.query(
      `INSERT INTO notifications (user_id,type,title,message,link_url) VALUES (?,'PURCHASE','New purchase request',?,?)`,
      [product.seller_id, `${req.user.name} offered ₹${Number(offeredPrice || product.asking_price).toLocaleString('en-IN')} for ${product.name}.`, '/dashboard.html#purchases']
    );
    await connection.commit();
    res.status(201).json({ message: 'Purchase request sent.', purchaseRequestId: result.insertId });
  } catch (error) {
    await connection.rollback();
    next(error);
  } finally { connection.release(); }
});

router.get('/mine', async (req, res, next) => {
  try {
    const [outgoing] = await pool.query(
      `SELECT pr.*,p.name product_name,p.asking_price,u.full_name seller_name,
       (SELECT image_url FROM product_images WHERE product_id=p.id ORDER BY sort_order,id LIMIT 1) image_url
       FROM purchase_requests pr JOIN products p ON p.id=pr.product_id JOIN users u ON u.id=p.seller_id
       WHERE pr.buyer_id=? ORDER BY pr.created_at DESC`,
      [req.user.id]
    );
    const [incoming] = await pool.query(
      `SELECT pr.*,p.name product_name,p.asking_price,u.full_name buyer_name,
       (SELECT image_url FROM product_images WHERE product_id=p.id ORDER BY sort_order,id LIMIT 1) image_url
       FROM purchase_requests pr JOIN products p ON p.id=pr.product_id JOIN users u ON u.id=pr.buyer_id
       WHERE p.seller_id=? ORDER BY pr.created_at DESC`,
      [req.user.id]
    );
    res.json({ outgoing, incoming });
  } catch (error) { next(error); }
});

router.patch('/:id/status', async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    const action = String(req.body.status || '').toUpperCase();
    if (!['ACCEPTED','REJECTED','CANCELLED'].includes(action)) return res.status(400).json({ message: 'Invalid status.' });
    await connection.beginTransaction();
    const [rows] = await connection.query(
      `SELECT pr.*,p.seller_id,p.name FROM purchase_requests pr JOIN products p ON p.id=pr.product_id WHERE pr.id=? FOR UPDATE`,
      [req.params.id]
    );
    const request = rows[0];
    if (!request || request.status !== 'PENDING') { await connection.rollback(); return res.status(400).json({ message: 'Request is no longer active.' }); }
    const sellerAction = ['ACCEPTED','REJECTED'].includes(action) && request.seller_id === req.user.id;
    const buyerCancel = action === 'CANCELLED' && request.buyer_id === req.user.id;
    if (!sellerAction && !buyerCancel) { await connection.rollback(); return res.status(403).json({ message: 'You cannot perform this action.' }); }

    await connection.query('UPDATE purchase_requests SET status=? WHERE id=?', [action, req.params.id]);
    let transactionId = null;
    if (action === 'ACCEPTED') {
      const [tx] = await connection.query(
        `INSERT INTO transactions (product_id,buyer_id,seller_id,purchase_request_id,transaction_type,final_amount,payment_method,payment_status,status,handover_code)
         VALUES (?,?,?,?,'PURCHASE',?,'DEMO_UPI','PENDING','PAYMENT_PENDING',?)`,
        [request.product_id, request.buyer_id, request.seller_id, request.id, request.offered_price, makeCode()]
      );
      transactionId = tx.insertId;
      await connection.query("UPDATE products SET status='RESERVED',reservation_until=DATE_ADD(NOW(),INTERVAL 48 HOUR) WHERE id=?", [request.product_id]);
    }
    await connection.query(
      `INSERT INTO notifications (user_id,type,title,message,link_url) VALUES (?,'PURCHASE',?,?,?)`,
      [request.buyer_id, `Purchase request ${action.toLowerCase()}`, `Your request for ${request.name} was ${action.toLowerCase()}.`, action === 'ACCEPTED' ? `/payment.html?transaction=${transactionId}` : '/dashboard.html#purchases']
    );
    await connection.commit();
    res.json({ message: `Purchase request ${action.toLowerCase()}.`, transactionId });
  } catch (error) {
    await connection.rollback();
    next(error);
  } finally { connection.release(); }
});

module.exports = router;
