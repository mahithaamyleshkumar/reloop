const express = require('express');
const pool = require('../config/db');
const { authRequired } = require('../middleware/auth');
const adminRequired = require('../middleware/admin');

const router = express.Router();
router.use(authRequired, adminRequired);

router.get('/stats', async (_req, res, next) => {
  try {
    const [[totals]] = await pool.query(
      `SELECT
       (SELECT COUNT(*) FROM users WHERE role='USER') total_users,
       (SELECT COUNT(*) FROM users WHERE status='ACTIVE' AND role='USER') active_users,
       (SELECT COUNT(*) FROM products) total_products,
       (SELECT COUNT(*) FROM products WHERE status='AVAILABLE') available_products,
       (SELECT COUNT(*) FROM transactions) total_transactions,
       (SELECT COUNT(*) FROM transactions WHERE status='COMPLETED') completed_transactions,
       (SELECT COUNT(*) FROM exchange_requests WHERE status='COMPLETED') successful_exchanges,
       (SELECT COUNT(*) FROM reports WHERE status IN ('OPEN','INVESTIGATING')) pending_reports,
       (SELECT COALESCE(SUM(final_amount),0) FROM transactions WHERE status='COMPLETED') transaction_value`
    );
    const [categoryData] = await pool.query(
      `SELECT c.name,COUNT(p.id) product_count FROM categories c LEFT JOIN products p ON p.category_id=c.id
       GROUP BY c.id,c.name ORDER BY product_count DESC LIMIT 8`
    );
    const [monthlyData] = await pool.query(
      `SELECT DATE_FORMAT(created_at,'%Y-%m') month,COUNT(*) transaction_count,
       SUM(CASE WHEN status='COMPLETED' THEN 1 ELSE 0 END) completed_count
       FROM transactions WHERE created_at>=DATE_SUB(CURDATE(),INTERVAL 6 MONTH)
       GROUP BY DATE_FORMAT(created_at,'%Y-%m') ORDER BY month`
    );
    res.json({ totals, categoryData, monthlyData });
  } catch (error) { next(error); }
});

router.get('/users', async (req, res, next) => {
  try {
    const search = `%${req.query.search || ''}%`;
    const [users] = await pool.query(
      `SELECT id,full_name,email,phone,city,college,role,is_verified,trust_score,status,created_at
       FROM users WHERE full_name LIKE ? OR email LIKE ? ORDER BY created_at DESC LIMIT 200`,
      [search, search]
    );
    res.json({ users });
  } catch (error) { next(error); }
});

router.patch('/users/:id/status', async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    const status = String(req.body.status || '').toUpperCase();
    if (!['ACTIVE','SUSPENDED','DEACTIVATED'].includes(status)) return res.status(400).json({ message: 'Invalid user status.' });
    if (Number(req.params.id) === req.user.id) return res.status(400).json({ message: 'You cannot change your own administrator status.' });
    await connection.beginTransaction();
    await connection.query('UPDATE users SET status=? WHERE id=?', [status, req.params.id]);
    await connection.query(
      `INSERT INTO admin_actions (admin_id,action_type,target_type,target_id,note) VALUES (?,'USER_STATUS','USER',?,?)`,
      [req.user.id, req.params.id, `${status}: ${req.body.note || ''}`]
    );
    await connection.commit();
    res.json({ message: `User marked as ${status.toLowerCase()}.` });
  } catch (error) { await connection.rollback(); next(error); }
  finally { connection.release(); }
});

router.get('/products', async (req, res, next) => {
  try {
    const [products] = await pool.query(
      `SELECT p.id,p.name,p.asking_price,p.status,p.city,p.created_at,c.name category_name,u.full_name seller_name
       FROM products p JOIN categories c ON c.id=p.category_id JOIN users u ON u.id=p.seller_id
       ORDER BY p.created_at DESC LIMIT 250`
    );
    res.json({ products });
  } catch (error) { next(error); }
});

router.patch('/products/:id/status', async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    const status = String(req.body.status || '').toUpperCase();
    if (!['AVAILABLE','HIDDEN','REJECTED'].includes(status)) return res.status(400).json({ message: 'Invalid product status.' });
    await connection.beginTransaction();
    await connection.query('UPDATE products SET status=? WHERE id=?', [status, req.params.id]);
    await connection.query(
      `INSERT INTO admin_actions (admin_id,action_type,target_type,target_id,note) VALUES (?,'PRODUCT_STATUS','PRODUCT',?,?)`,
      [req.user.id, req.params.id, `${status}: ${req.body.note || ''}`]
    );
    await connection.commit();
    res.json({ message: `Product marked as ${status.toLowerCase()}.` });
  } catch (error) { await connection.rollback(); next(error); }
  finally { connection.release(); }
});

router.get('/reports', async (_req, res, next) => {
  try {
    const [reports] = await pool.query(
      `SELECT r.*,reporter.full_name reporter_name,reported.full_name reported_user_name,p.name product_name
       FROM reports r JOIN users reporter ON reporter.id=r.reporter_id
       LEFT JOIN users reported ON reported.id=r.reported_user_id
       LEFT JOIN products p ON p.id=r.product_id ORDER BY FIELD(r.status,'OPEN','INVESTIGATING','RESOLVED','DISMISSED'),r.created_at DESC`
    );
    res.json({ reports });
  } catch (error) { next(error); }
});

router.patch('/reports/:id', async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    const status = String(req.body.status || '').toUpperCase();
    if (!['INVESTIGATING','RESOLVED','DISMISSED'].includes(status)) return res.status(400).json({ message: 'Invalid report status.' });
    await connection.beginTransaction();
    await connection.query('UPDATE reports SET status=?,resolution_note=? WHERE id=?', [status, req.body.resolutionNote || null, req.params.id]);
    await connection.query(
      `INSERT INTO admin_actions (admin_id,action_type,target_type,target_id,note) VALUES (?,'REPORT_REVIEW','REPORT',?,?)`,
      [req.user.id, req.params.id, `${status}: ${req.body.resolutionNote || ''}`]
    );
    await connection.commit();
    res.json({ message: 'Report updated.' });
  } catch (error) { await connection.rollback(); next(error); }
  finally { connection.release(); }
});

router.get('/audit', async (_req, res, next) => {
  try {
    const [logs] = await pool.query(
      `SELECT a.*,u.full_name user_name FROM audit_logs a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.created_at DESC LIMIT 300`
    );
    res.json({ logs });
  } catch (error) { next(error); }
});

module.exports = router;
