require('dotenv').config();
const path = require('path');
const http = require('http');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const pool = require('./config/db');

const app = express();
const server = http.createServer(app);
const io = new Server(server);
app.set('io', io);

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use('/uploads', express.static(path.join(__dirname, 'public', 'uploads')));
app.use(express.static(path.join(__dirname, 'public')));

app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/users', require('./routes/userRoutes'));
app.use('/api/categories', require('./routes/categoryRoutes'));
app.use('/api/products', require('./routes/productRoutes'));
app.use('/api/exchanges', require('./routes/exchangeRoutes'));
app.use('/api/purchases', require('./routes/purchaseRoutes'));
app.use('/api/chat', require('./routes/chatRoutes'));
app.use('/api/transactions', require('./routes/transactionRoutes'));
app.use('/api/reviews', require('./routes/reviewRoutes'));
app.use('/api/notifications', require('./routes/notificationRoutes'));
app.use('/api/reports', require('./routes/reportRoutes'));
app.use('/api/admin', require('./routes/adminRoutes'));
app.use('/api/insights', require('./routes/insightRoutes'));

app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', database: 'connected' });
  } catch (error) {
    res.status(500).json({ status: 'error', database: 'disconnected', message: error.message });
  }
});

function parseCookie(cookieHeader = '') {
  return Object.fromEntries(cookieHeader.split(';').map(v => v.trim().split('=').map(decodeURIComponent)).filter(v => v.length === 2));
}

io.use((socket, next) => {
  try {
    const cookies = parseCookie(socket.handshake.headers.cookie || '');
    if (!cookies.token) return next(new Error('Authentication required'));
    socket.user = jwt.verify(cookies.token, process.env.JWT_SECRET);
    next();
  } catch (_error) {
    next(new Error('Invalid session'));
  }
});

io.on('connection', (socket) => {
  socket.on('joinConversation', async (conversationId) => {
    const [rows] = await pool.query(
      'SELECT id FROM conversations WHERE id = ? AND (buyer_id = ? OR seller_id = ?)',
      [conversationId, socket.user.id, socket.user.id]
    );
    if (rows.length) socket.join(`conversation:${conversationId}`);
  });

  socket.on('sendMessage', async ({ conversationId, messageText }) => {
    const cleanText = String(messageText || '').trim().slice(0, 2000);
    if (!cleanText) return;
    const [allowed] = await pool.query(
      `SELECT c.id FROM conversations c
       WHERE c.id=? AND (c.buyer_id=? OR c.seller_id=?)
       AND NOT EXISTS (
         SELECT 1 FROM blocked_users b
         WHERE (b.user_id=c.buyer_id AND b.blocked_user_id=c.seller_id)
            OR (b.user_id=c.seller_id AND b.blocked_user_id=c.buyer_id)
       )`,
      [conversationId, socket.user.id, socket.user.id]
    );
    if (!allowed.length) return;

    const [result] = await pool.query(
      'INSERT INTO messages (conversation_id, sender_id, message_text, attachment_url) VALUES (?, ?, ?, NULL)',
      [conversationId, socket.user.id, cleanText]
    );
    const payload = {
      id: result.insertId,
      conversation_id: Number(conversationId),
      sender_id: socket.user.id,
      sender_name: socket.user.name,
      message_text: cleanText,
      attachment_url: null,
      created_at: new Date().toISOString()
    };
    io.to(`conversation:${conversationId}`).emit('newMessage', payload);
  });
});

app.use((error, _req, res, _next) => {
  console.error(error);
  if (error.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ message: 'Each image must be under 5 MB.' });
  res.status(500).json({ message: 'Something went wrong on the server.' });
});

const port = Number(process.env.PORT || 3000);
server.listen(port, () => console.log(`ReLoop running at http://localhost:${port}`));

// Release expired reservations every ten minutes.
setInterval(async () => {
  try {
    await pool.query(`UPDATE transactions t JOIN products p ON p.id=t.product_id
      SET t.status='CANCELLED'
      WHERE p.status='RESERVED' AND p.reservation_until<NOW() AND t.status NOT IN ('COMPLETED','CANCELLED')`);
    await pool.query("UPDATE products SET status='AVAILABLE', reservation_until=NULL WHERE status='RESERVED' AND reservation_until < NOW()");
    await pool.query("UPDATE exchange_requests SET status='EXPIRED' WHERE status IN ('PENDING','COUNTERED') AND expiry_date < NOW()");
  } catch (error) {
    console.error('Reservation cleanup failed:', error.message);
  }
}, 10 * 60 * 1000);
