const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const pool = require('../config/db');
const { authRequired } = require('../middleware/auth');

const router = express.Router();
router.use(authRequired);

const uploadDir = path.join(__dirname, '..', 'public', 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });
const attachmentUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadDir),
    filename: (_req, file, cb) => cb(null, `chat-${Date.now()}-${Math.random().toString(36).slice(2,9)}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g,'_')}`)
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => cb(null, ['image/jpeg','image/png','image/webp'].includes(file.mimetype))
});

async function conversationAccess(conversationId, userId) {
  const [rows] = await pool.query(
    `SELECT c.*, CASE WHEN c.buyer_id=? THEN c.seller_id ELSE c.buyer_id END other_user_id
     FROM conversations c
     WHERE c.id=? AND (c.buyer_id=? OR c.seller_id=?)`,
    [userId, conversationId, userId, userId]
  );
  return rows[0];
}

async function isBlocked(userA, userB) {
  const [rows] = await pool.query(
    `SELECT 1 FROM blocked_users WHERE (user_id=? AND blocked_user_id=?) OR (user_id=? AND blocked_user_id=?) LIMIT 1`,
    [userA, userB, userB, userA]
  );
  return rows.length > 0;
}

router.post('/conversations', async (req, res, next) => {
  try {
    const [products] = await pool.query('SELECT id,seller_id FROM products WHERE id=?', [req.body.productId]);
    const product = products[0];
    if (!product) return res.status(404).json({ message: 'Product not found.' });
    if (product.seller_id === req.user.id) return res.status(400).json({ message: 'You cannot start a chat on your own product.' });
    if (await isBlocked(req.user.id, product.seller_id)) return res.status(403).json({ message: 'This conversation is unavailable because one user has blocked the other.' });
    await pool.query(
      `INSERT INTO conversations (product_id,buyer_id,seller_id) VALUES (?,?,?)
       ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id)`,
      [product.id, req.user.id, product.seller_id]
    );
    const [[row]] = await pool.query('SELECT LAST_INSERT_ID() id');
    res.status(201).json({ conversationId: row.id });
  } catch (error) { next(error); }
});

router.get('/conversations', async (req, res, next) => {
  try {
    const [conversations] = await pool.query(
      `SELECT c.id,c.product_id,p.name product_name,
       CASE WHEN c.buyer_id=? THEN seller.id ELSE buyer.id END other_user_id,
       CASE WHEN c.buyer_id=? THEN seller.full_name ELSE buyer.full_name END other_user_name,
       (SELECT image_url FROM product_images WHERE product_id=p.id ORDER BY sort_order,id LIMIT 1) product_image,
       (SELECT CASE WHEN attachment_url IS NOT NULL AND (message_text IS NULL OR message_text='') THEN '📷 Image' ELSE message_text END FROM messages WHERE conversation_id=c.id ORDER BY created_at DESC LIMIT 1) last_message,
       (SELECT created_at FROM messages WHERE conversation_id=c.id ORDER BY created_at DESC LIMIT 1) last_message_at,
       (SELECT COUNT(*) FROM messages WHERE conversation_id=c.id AND sender_id<>? AND is_read=FALSE) unread_count,
       EXISTS(SELECT 1 FROM blocked_users b WHERE b.user_id=? AND b.blocked_user_id=CASE WHEN c.buyer_id=? THEN c.seller_id ELSE c.buyer_id END) blocked_by_me,
       EXISTS(SELECT 1 FROM blocked_users b WHERE b.blocked_user_id=? AND b.user_id=CASE WHEN c.buyer_id=? THEN c.seller_id ELSE c.buyer_id END) blocked_by_other
       FROM conversations c JOIN products p ON p.id=c.product_id
       JOIN users buyer ON buyer.id=c.buyer_id JOIN users seller ON seller.id=c.seller_id
       WHERE c.buyer_id=? OR c.seller_id=? ORDER BY COALESCE(last_message_at,c.created_at) DESC`,
      [req.user.id, req.user.id, req.user.id, req.user.id, req.user.id, req.user.id, req.user.id, req.user.id, req.user.id]
    );
    res.json({ conversations });
  } catch (error) { next(error); }
});

router.get('/conversations/:id/messages', async (req, res, next) => {
  try {
    const allowed = await conversationAccess(req.params.id, req.user.id);
    if (!allowed) return res.status(403).json({ message: 'Access denied.' });
    await pool.query('UPDATE messages SET is_read=TRUE WHERE conversation_id=? AND sender_id<>?', [req.params.id, req.user.id]);
    const [messages] = await pool.query(
      `SELECT m.id,m.conversation_id,m.sender_id,m.message_text,m.attachment_url,m.is_read,m.created_at,u.full_name sender_name
       FROM messages m JOIN users u ON u.id=m.sender_id WHERE m.conversation_id=? ORDER BY m.created_at ASC LIMIT 300`,
      [req.params.id]
    );
    res.json({ messages });
  } catch (error) { next(error); }
});

router.post('/conversations/:id/messages', attachmentUpload.single('attachment'), async (req, res, next) => {
  try {
    const allowed = await conversationAccess(req.params.id, req.user.id);
    if (!allowed) return res.status(403).json({ message: 'Access denied.' });
    if (await isBlocked(req.user.id, allowed.other_user_id)) return res.status(403).json({ message: 'Messages cannot be sent while either user is blocked.' });
    const messageText = String(req.body.messageText || '').trim().slice(0, 2000);
    const attachmentUrl = req.file ? `/uploads/${req.file.filename}` : null;
    if (!messageText && !attachmentUrl) return res.status(400).json({ message: 'Write a message or attach an image.' });
    const [result] = await pool.query(
      'INSERT INTO messages (conversation_id,sender_id,message_text,attachment_url) VALUES (?,?,?,?)',
      [req.params.id, req.user.id, messageText || null, attachmentUrl]
    );
    const payload = {
      id: result.insertId,
      conversation_id: Number(req.params.id),
      sender_id: req.user.id,
      sender_name: req.user.name,
      message_text: messageText || null,
      attachment_url: attachmentUrl,
      created_at: new Date().toISOString()
    };
    req.app.get('io').to(`conversation:${req.params.id}`).emit('newMessage', payload);
    res.status(201).json({ message: payload });
  } catch (error) { next(error); }
});

router.post('/block', async (req, res, next) => {
  try {
    const blockedUserId = Number(req.body.blockedUserId);
    if (!blockedUserId || blockedUserId === req.user.id) return res.status(400).json({ message: 'Select a valid user to block.' });
    await pool.query('INSERT IGNORE INTO blocked_users (user_id,blocked_user_id) VALUES (?,?)', [req.user.id, blockedUserId]);
    res.json({ message: 'User blocked. New messages are disabled.' });
  } catch (error) { next(error); }
});

router.delete('/block/:userId', async (req, res, next) => {
  try {
    await pool.query('DELETE FROM blocked_users WHERE user_id=? AND blocked_user_id=?', [req.user.id, req.params.userId]);
    res.json({ message: 'User unblocked.' });
  } catch (error) { next(error); }
});

module.exports = router;
