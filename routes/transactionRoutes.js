const express = require('express');
const crypto = require('crypto');
const QRCode = require('qrcode');
const pool = require('../config/db');
const { authRequired } = require('../middleware/auth');

const router = express.Router();
router.use(authRequired);

router.get('/mine', async (req, res, next) => {
  try {
    const [transactions] = await pool.query(
      `SELECT t.*,p.name product_name,b.full_name buyer_name,s.full_name seller_name,
       (SELECT image_url FROM product_images WHERE product_id=p.id ORDER BY sort_order,id LIMIT 1) image_url,
       (SELECT COUNT(*) FROM reviews r WHERE r.transaction_id=t.id AND r.reviewer_id=?) reviewed_by_me
       FROM transactions t JOIN products p ON p.id=t.product_id JOIN users b ON b.id=t.buyer_id JOIN users s ON s.id=t.seller_id
       WHERE t.buyer_id=? OR t.seller_id=? ORDER BY t.created_at DESC`,
      [req.user.id, req.user.id, req.user.id]
    );
    res.json({ transactions });
  } catch (error) { next(error); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT t.*,p.name product_name,b.full_name buyer_name,s.full_name seller_name
       FROM transactions t JOIN products p ON p.id=t.product_id JOIN users b ON b.id=t.buyer_id JOIN users s ON s.id=t.seller_id
       WHERE t.id=? AND (t.buyer_id=? OR t.seller_id=?)`,
      [req.params.id, req.user.id, req.user.id]
    );
    if (!rows.length) return res.status(404).json({ message: 'Transaction not found.' });
    res.json({ transaction: rows[0] });
  } catch (error) { next(error); }
});

router.post('/:id/pay', async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    const { method = 'DEMO_UPI', paymentIdentifier = '' } = req.body;
    if (!['DEMO_UPI','DEMO_CARD'].includes(method)) return res.status(400).json({ message: 'Select a valid demo payment method.' });
    await connection.beginTransaction();
    const [rows] = await connection.query(
      `SELECT * FROM transactions WHERE id=? AND buyer_id=? AND transaction_type='PURCHASE' FOR UPDATE`,
      [req.params.id, req.user.id]
    );
    const transaction = rows[0];
    if (!transaction) { await connection.rollback(); return res.status(404).json({ message: 'Transaction not found.' }); }
    if (transaction.payment_status === 'PAID') { await connection.rollback(); return res.status(400).json({ message: 'Payment is already complete.' }); }

    const reference = `DEMO-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    await connection.query(
      `INSERT INTO demo_payments (transaction_id,payer_id,amount,method,reference_number,status)
       VALUES (?,?,?,?,?,'SUCCESS')`,
      [transaction.id, req.user.id, transaction.final_amount, method, reference]
    );
    await connection.query(
      `UPDATE transactions SET payment_method=?,payment_status='PAID',status='HANDOVER_PENDING' WHERE id=?`,
      [method, transaction.id]
    );
    await connection.query(
      `INSERT INTO notifications (user_id,type,title,message,link_url) VALUES (?,'PAYMENT','Demo payment completed',?,?)`,
      [transaction.seller_id, `Demo payment of ₹${Number(transaction.final_amount).toLocaleString('en-IN')} was completed.`, '/dashboard.html#transactions']
    );
    await connection.query(
      `INSERT INTO audit_logs (user_id,action,entity_type,entity_id,metadata) VALUES (?,'DEMO_PAYMENT','TRANSACTION',?,JSON_OBJECT('reference',?,'identifier',?))`,
      [req.user.id, transaction.id, reference, String(paymentIdentifier).slice(0,100)]
    );
    await connection.commit();
    res.json({ message: 'Demo payment successful.', referenceNumber: reference });
  } catch (error) {
    await connection.rollback();
    next(error);
  } finally { connection.release(); }
});

router.get('/:id/qr', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      'SELECT id,handover_code FROM transactions WHERE id=? AND (buyer_id=? OR seller_id=?)',
      [req.params.id, req.user.id, req.user.id]
    );
    if (!rows.length) return res.status(404).json({ message: 'Transaction not found.' });
    const payload = JSON.stringify({ app: 'ReLoop', transactionId: rows[0].id, handoverCode: rows[0].handover_code });
    const qrDataUrl = await QRCode.toDataURL(payload, { width: 320, margin: 2 });
    res.json({ qrDataUrl, handoverCode: rows[0].handover_code });
  } catch (error) { next(error); }
});

router.post('/:id/confirm-handover', async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.query('SELECT * FROM transactions WHERE id=? FOR UPDATE', [req.params.id]);
    const transaction = rows[0];
    if (!transaction || ![transaction.buyer_id, transaction.seller_id].includes(req.user.id)) {
      await connection.rollback();
      return res.status(404).json({ message: 'Transaction not found.' });
    }
    if (transaction.transaction_type === 'PURCHASE' && transaction.payment_status !== 'PAID') {
      await connection.rollback();
      return res.status(400).json({ message: 'Complete the demo payment before confirming handover.' });
    }
    if (String(req.body.handoverCode || '').toUpperCase() !== transaction.handover_code.toUpperCase()) {
      await connection.rollback();
      return res.status(400).json({ message: 'Incorrect handover code.' });
    }

    const field = req.user.id === transaction.buyer_id ? 'buyer_confirmed' : 'seller_confirmed';
    await connection.query(`UPDATE transactions SET ${field}=TRUE WHERE id=?`, [transaction.id]);
    const [[updated]] = await connection.query('SELECT * FROM transactions WHERE id=?', [transaction.id]);
    let completed = false;
    if (updated.buyer_confirmed && updated.seller_confirmed) {
      completed = true;
      await connection.query("UPDATE transactions SET status='COMPLETED',completed_at=NOW() WHERE id=?", [transaction.id]);
      await connection.query(`UPDATE products SET status=?,reservation_until=NULL WHERE id=?`, [transaction.transaction_type === 'EXCHANGE' ? 'EXCHANGED' : 'SOLD', transaction.product_id]);
      if (transaction.exchange_request_id) {
        const [[exchange]] = await connection.query('SELECT offered_product_id FROM exchange_requests WHERE id=?', [transaction.exchange_request_id]);
        if (exchange) await connection.query("UPDATE products SET status='EXCHANGED',reservation_until=NULL WHERE id=?", [exchange.offered_product_id]);
        await connection.query("UPDATE exchange_requests SET status='COMPLETED' WHERE id=?", [transaction.exchange_request_id]);
      }
      await connection.query(
        `INSERT INTO notifications (user_id,type,title,message,link_url) VALUES
         (?,'TRANSACTION','Transaction completed','Both users confirmed the handover. You can now leave a review.',?),
         (?,'TRANSACTION','Transaction completed','Both users confirmed the handover. You can now leave a review.',?)`,
        [transaction.buyer_id, '/dashboard.html#transactions', transaction.seller_id, '/dashboard.html#transactions']
      );
    }
    await connection.commit();
    res.json({ message: completed ? 'Handover completed successfully.' : 'Your handover confirmation was recorded.', completed });
  } catch (error) {
    await connection.rollback();
    next(error);
  } finally { connection.release(); }
});

router.patch('/:id/status', async (req, res, next) => {
  try {
    const status = String(req.body.status || '').toUpperCase();
    if (!['MEETING_SCHEDULED','HANDOVER_PENDING','DISPUTED','CANCELLED'].includes(status)) {
      return res.status(400).json({ message: 'Invalid transaction status.' });
    }
    const [result] = await pool.query(
      `UPDATE transactions SET status=? WHERE id=? AND (buyer_id=? OR seller_id=?) AND status<>'COMPLETED'`,
      [status, req.params.id, req.user.id, req.user.id]
    );
    if (!result.affectedRows) return res.status(400).json({ message: 'Transaction could not be updated.' });
    res.json({ message: 'Transaction status updated.' });
  } catch (error) { next(error); }
});

module.exports = router;
