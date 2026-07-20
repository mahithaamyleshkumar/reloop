const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const pool = require('../config/db');
const { authRequired, optionalAuth } = require('../middleware/auth');
const { estimatePrice } = require('../utils/scoring');

const router = express.Router();
const uploadDir = path.join(__dirname, '..', 'public', 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    const safe = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `${Date.now()}-${Math.random().toString(36).slice(2, 9)}-${safe}`);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024, files: 5 },
  fileFilter: (_req, file, cb) => cb(null, ['image/jpeg','image/png','image/webp'].includes(file.mimetype))
});

router.get('/', optionalAuth, async (req, res, next) => {
  try {
    const { search, category, condition, listingType, minPrice, maxPrice, city, college, campusOnly, sort = 'newest', limit = 24, offset = 0 } = req.query;
    const conditions = ["p.status='AVAILABLE'", "u.status='ACTIVE'", "c.is_active=TRUE"];
    const params = [];

    if (search) {
      conditions.push('(p.name LIKE ? OR p.description LIKE ? OR c.name LIKE ? OR u.full_name LIKE ?)');
      const term = `%${search}%`;
      params.push(term, term, term, term);
    }
    if (category) { conditions.push('p.category_id=?'); params.push(category); }
    if (condition) { conditions.push('p.product_condition=?'); params.push(condition); }
    if (listingType) { conditions.push("(p.listing_type=? OR p.listing_type='BOTH')"); params.push(listingType); }
    if (minPrice) { conditions.push('p.asking_price>=?'); params.push(Number(minPrice)); }
    if (maxPrice) { conditions.push('p.asking_price<=?'); params.push(Number(maxPrice)); }
    if (city) { conditions.push('p.city LIKE ?'); params.push(`%${city}%`); }
    if (college) { conditions.push('p.college LIKE ?'); params.push(`%${college}%`); }
    if (campusOnly === 'true' && req.user) {
      const [[user]] = await pool.query('SELECT college FROM users WHERE id=?', [req.user.id]);
      if (user?.college) { conditions.push('p.college=?'); params.push(user.college); }
    }

    const orderMap = {
      newest: 'p.created_at DESC',
      priceLow: 'p.asking_price ASC',
      priceHigh: 'p.asking_price DESC',
      popular: 'p.view_count DESC',
      trusted: 'u.trust_score DESC'
    };
    const safeLimit = Math.min(60, Math.max(1, Number(limit) || 24));
    const safeOffset = Math.max(0, Number(offset) || 0);

    const [products] = await pool.query(
      `SELECT p.id, p.name, p.description, p.product_condition, p.original_price, p.asking_price,
       p.listing_type, p.negotiable, p.city, p.college, p.purchase_year, p.status, p.view_count, p.created_at,
       c.id AS category_id, c.name AS category_name, c.icon AS category_icon,
       u.id AS seller_id, u.full_name AS seller_name, u.trust_score,
       (SELECT image_url FROM product_images WHERE product_id=p.id ORDER BY sort_order,id LIMIT 1) AS image_url,
       ${req.user ? '(SELECT COUNT(*) FROM wishlists w WHERE w.user_id=? AND w.product_id=p.id)' : '0'} AS is_wishlisted
       FROM products p JOIN categories c ON c.id=p.category_id JOIN users u ON u.id=p.seller_id
       WHERE ${conditions.join(' AND ')} ORDER BY ${orderMap[sort] || orderMap.newest} LIMIT ? OFFSET ?`,
      [...(req.user ? [req.user.id] : []), ...params, safeLimit, safeOffset]
    );
    res.json({ products });
  } catch (error) { next(error); }
});

router.get('/mine', authRequired, async (req, res, next) => {
  try {
    const [products] = await pool.query(
      `SELECT p.*, c.name category_name,
       (SELECT image_url FROM product_images WHERE product_id=p.id ORDER BY sort_order,id LIMIT 1) image_url
       FROM products p JOIN categories c ON c.id=p.category_id WHERE p.seller_id=? ORDER BY p.created_at DESC`,
      [req.user.id]
    );
    res.json({ products });
  } catch (error) { next(error); }
});

router.get('/wishlist', authRequired, async (req, res, next) => {
  try {
    const [products] = await pool.query(
      `SELECT p.*, c.name category_name, u.full_name seller_name, u.trust_score,
       (SELECT image_url FROM product_images WHERE product_id=p.id ORDER BY sort_order,id LIMIT 1) image_url
       FROM wishlists w JOIN products p ON p.id=w.product_id JOIN categories c ON c.id=p.category_id JOIN users u ON u.id=p.seller_id
       WHERE w.user_id=? ORDER BY w.created_at DESC`,
      [req.user.id]
    );
    res.json({ products });
  } catch (error) { next(error); }
});

router.get('/:id', optionalAuth, async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT p.*, c.name AS category_name, c.icon AS category_icon,
       u.full_name AS seller_name, u.avatar_url AS seller_avatar, u.trust_score, u.is_verified,
       (SELECT COALESCE(AVG(r.rating),0) FROM reviews r WHERE r.reviewed_user_id=u.id) AS seller_rating,
       ${req.user ? '(SELECT COUNT(*) FROM wishlists w WHERE w.user_id=? AND w.product_id=p.id)' : '0'} AS is_wishlisted
       FROM products p JOIN categories c ON c.id=p.category_id JOIN users u ON u.id=p.seller_id WHERE p.id=?`,
      [...(req.user ? [req.user.id] : []), req.params.id]
    );
    if (!rows.length) return res.status(404).json({ message: 'Product not found.' });
    const [images] = await pool.query('SELECT image_url FROM product_images WHERE product_id=? ORDER BY sort_order,id', [req.params.id]);
    await pool.query('UPDATE products SET view_count=view_count+1 WHERE id=?', [req.params.id]);
    await pool.query('INSERT INTO product_views (product_id,user_id) VALUES (?,?)', [req.params.id, req.user?.id || null]);
    res.json({ product: { ...rows[0], images: images.map(i => i.image_url) } });
  } catch (error) { next(error); }
});

router.post('/', authRequired, upload.array('images', 5), async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    const { categoryId, name, description, condition, originalPrice, askingPrice, listingType, negotiable, city, college, purchaseYear, conditionDetails } = req.body;
    if (!categoryId || !name || !description || !condition || !originalPrice || !askingPrice || !city) {
      return res.status(400).json({ message: 'Please complete all required product fields.' });
    }
    await connection.beginTransaction();
    const [result] = await connection.query(
      `INSERT INTO products (seller_id, category_id, name, description, product_condition, original_price, asking_price,
       listing_type, negotiable, city, college, purchase_year, condition_details)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [req.user.id, categoryId, name.trim(), description.trim(), condition, Number(originalPrice), Number(askingPrice), listingType || 'BOTH', negotiable !== 'false', city.trim(), college || null, purchaseYear || null, conditionDetails || null]
    );
    for (const [index, file] of (req.files || []).entries()) {
      await connection.query('INSERT INTO product_images (product_id,image_url,sort_order) VALUES (?,?,?)', [result.insertId, `/uploads/${file.filename}`, index]);
    }
    await connection.query(
      `INSERT INTO notifications (user_id,type,title,message,link_url)
       SELECT DISTINCT w.user_id,'RECOMMENDATION','New similar listing',?,?
       FROM wishlists w JOIN products wp ON wp.id=w.product_id
       WHERE wp.category_id=? AND w.user_id<>?`,
      [`${name.trim()} was just listed in a category you follow.`, `/product.html?id=${result.insertId}`, categoryId, req.user.id]
    );
    await connection.query('INSERT INTO audit_logs (user_id,action,entity_type,entity_id) VALUES (?,"CREATE_PRODUCT","PRODUCT",?)', [req.user.id, result.insertId]);
    await connection.commit();
    res.status(201).json({ message: 'Product listed successfully.', productId: result.insertId });
  } catch (error) {
    await connection.rollback();
    next(error);
  } finally { connection.release(); }
});

router.put('/:id', authRequired, async (req, res, next) => {
  try {
    const [owned] = await pool.query('SELECT id,name,asking_price FROM products WHERE id=? AND seller_id=?', [req.params.id, req.user.id]);
    if (!owned.length) return res.status(403).json({ message: 'You can only edit your own listing.' });
    if (req.body.status !== undefined && !['AVAILABLE','HIDDEN'].includes(String(req.body.status).toUpperCase())) {
      return res.status(400).json({ message: 'Owners may only show or hide their listing.' });
    }
    if (req.body.name !== undefined && String(req.body.name).trim().length < 2) return res.status(400).json({ message: 'Product name is too short.' });
    if (req.body.description !== undefined && String(req.body.description).trim().length < 10) return res.status(400).json({ message: 'Product description should contain at least 10 characters.' });
    const allowed = ['name','description','asking_price','listing_type','negotiable','city','college','status'];
    const updates = [];
    const params = [];
    for (const key of allowed) {
      if (req.body[key] !== undefined) { updates.push(`${key}=?`); params.push(req.body[key]); }
    }
    if (!updates.length) return res.status(400).json({ message: 'No changes supplied.' });
    params.push(req.params.id);
    await pool.query(`UPDATE products SET ${updates.join(',')} WHERE id=?`, params);
    if (req.body.asking_price !== undefined && Number(req.body.asking_price) !== Number(owned[0].asking_price)) {
      await pool.query(
        `INSERT INTO notifications (user_id,type,title,message,link_url)
         SELECT user_id,'PRICE_CHANGE','Wishlist price changed',?,? FROM wishlists WHERE product_id=?`,
        [`${owned[0].name} is now listed at ₹${Number(req.body.asking_price).toLocaleString('en-IN')}.`, `/product.html?id=${req.params.id}`, req.params.id]
      );
    }
    res.json({ message: 'Product updated.' });
  } catch (error) { next(error); }
});

router.delete('/:id', authRequired, async (req, res, next) => {
  try {
    const [result] = await pool.query("DELETE FROM products WHERE id=? AND seller_id=? AND status IN ('AVAILABLE','HIDDEN','REJECTED','PENDING_APPROVAL')", [req.params.id, req.user.id]);
    if (!result.affectedRows) return res.status(400).json({ message: 'Listing could not be deleted.' });
    res.json({ message: 'Listing deleted.' });
  } catch (error) { next(error); }
});

router.post('/:id/wishlist', authRequired, async (req, res, next) => {
  try {
    const [existing] = await pool.query('SELECT user_id FROM wishlists WHERE user_id=? AND product_id=?', [req.user.id, req.params.id]);
    if (existing.length) {
      await pool.query('DELETE FROM wishlists WHERE user_id=? AND product_id=?', [req.user.id, req.params.id]);
      return res.json({ wishlisted: false, message: 'Removed from wishlist.' });
    }
    await pool.query('INSERT INTO wishlists (user_id,product_id) VALUES (?,?)', [req.user.id, req.params.id]);
    res.json({ wishlisted: true, message: 'Added to wishlist.' });
  } catch (error) { next(error); }
});

router.post('/price-suggestion/calculate', authRequired, async (req, res, next) => {
  try {
    const { originalPrice, purchaseYear, condition, categoryId } = req.body;
    const [[avg]] = await pool.query(
      `SELECT AVG(asking_price) AS category_average FROM products WHERE category_id=? AND product_condition=? AND status IN ('AVAILABLE','SOLD','EXCHANGED')`,
      [categoryId, condition]
    );
    res.json({ suggestion: estimatePrice({ originalPrice, purchaseYear, condition, categoryAverage: avg.category_average }) });
  } catch (error) { next(error); }
});

router.get('/:id/recommendations', async (req, res, next) => {
  try {
    const [baseRows] = await pool.query('SELECT category_id, asking_price, city FROM products WHERE id=?', [req.params.id]);
    if (!baseRows.length) return res.status(404).json({ message: 'Product not found.' });
    const base = baseRows[0];
    const [products] = await pool.query(
      `SELECT p.id,p.name,p.asking_price,p.product_condition,p.city,c.name category_name,
       (SELECT image_url FROM product_images WHERE product_id=p.id ORDER BY sort_order,id LIMIT 1) image_url,
       (CASE WHEN p.category_id=? THEN 50 ELSE 0 END + CASE WHEN p.city=? THEN 20 ELSE 0 END + GREATEST(0,30-ABS(p.asking_price-?)/GREATEST(?,1)*30)) AS match_score
       FROM products p JOIN categories c ON c.id=p.category_id
       WHERE p.id<>? AND p.status='AVAILABLE' ORDER BY match_score DESC LIMIT 6`,
      [base.category_id, base.city, base.asking_price, base.asking_price, req.params.id]
    );
    res.json({ products });
  } catch (error) { next(error); }
});

module.exports = router;
