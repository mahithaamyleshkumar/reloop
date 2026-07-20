const express = require('express');
const pool = require('../config/db');
const { authRequired } = require('../middleware/auth');
const adminRequired = require('../middleware/admin');

const router = express.Router();

router.get('/', async (_req, res, next) => {
  try {
    const [categories] = await pool.query('SELECT * FROM categories WHERE is_active=TRUE ORDER BY name');
    res.json({ categories });
  } catch (error) { next(error); }
});

router.post('/', authRequired, adminRequired, async (req, res, next) => {
  try {
    const name = String(req.body.name || '').trim();
    if (!name) return res.status(400).json({ message: 'Category name is required.' });
    const [result] = await pool.query('INSERT INTO categories (name, icon) VALUES (?,?)', [name, req.body.icon || '📦']);
    res.status(201).json({ message: 'Category added.', id: result.insertId });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ message: 'Category already exists.' });
    next(error);
  }
});

module.exports = router;
