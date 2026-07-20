const express = require('express');
const pool = require('../config/db');
const { authRequired } = require('../middleware/auth');

const router = express.Router();

router.get('/public', async (_req, res, next) => {
  try {
    const [[stats]] = await pool.query(
      `SELECT
       (SELECT COUNT(*) FROM users WHERE role='USER' AND status='ACTIVE') active_users,
       (SELECT COUNT(*) FROM products WHERE status='AVAILABLE') active_listings,
       (SELECT COUNT(*) FROM transactions WHERE status='COMPLETED') completed_exchanges,
       (SELECT COALESCE(SUM(original_price-asking_price),0) FROM products WHERE status IN ('SOLD','EXCHANGED')) estimated_savings`
    );
    res.json({ stats });
  } catch (error) { next(error); }
});

router.get('/sustainability', authRequired, async (req, res, next) => {
  try {
    const [[stats]] = await pool.query(
      `SELECT
       COUNT(*) items_reused,
       COALESCE(SUM(GREATEST(p.original_price-t.final_amount,0)),0) estimated_money_saved,
       COALESCE(SUM(CASE c.name
         WHEN 'Electronics' THEN 8.0 WHEN 'Mobile Phones' THEN 0.8 WHEN 'Furniture' THEN 15.0
         WHEN 'Books' THEN 0.5 WHEN 'Fashion' THEN 0.7 WHEN 'Home Appliances' THEN 12.0
         WHEN 'Sports Equipment' THEN 3.0 ELSE 2.0 END),0) estimated_waste_prevented_kg
       FROM transactions t JOIN products p ON p.id=t.product_id JOIN categories c ON c.id=p.category_id
       WHERE t.status='COMPLETED' AND (t.buyer_id=? OR t.seller_id=?)`,
      [req.user.id, req.user.id]
    );
    const [categoryBreakdown] = await pool.query(
      `SELECT c.name,COUNT(*) item_count FROM transactions t JOIN products p ON p.id=t.product_id JOIN categories c ON c.id=p.category_id
       WHERE t.status='COMPLETED' AND (t.buyer_id=? OR t.seller_id=?) GROUP BY c.id,c.name ORDER BY item_count DESC`,
      [req.user.id, req.user.id]
    );
    res.json({ stats, categoryBreakdown, disclaimer: 'Environmental values are simple project estimates, not audited scientific measurements.' });
  } catch (error) { next(error); }
});

router.get('/trending', async (_req, res, next) => {
  try {
    const [categories] = await pool.query(
      `SELECT c.id,c.name,c.icon,COUNT(pv.id) views_last_30_days
       FROM categories c LEFT JOIN products p ON p.category_id=c.id
       LEFT JOIN product_views pv ON pv.product_id=p.id AND pv.viewed_at>=DATE_SUB(NOW(),INTERVAL 30 DAY)
       GROUP BY c.id,c.name,c.icon ORDER BY views_last_30_days DESC LIMIT 6`
    );
    res.json({ categories });
  } catch (error) { next(error); }
});

module.exports = router;
