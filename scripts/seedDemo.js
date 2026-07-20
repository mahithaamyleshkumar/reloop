require('dotenv').config();
const bcrypt = require('bcryptjs');
const pool = require('../config/db');

async function main() {
  const passwordHash = await bcrypt.hash('Demo@123', 12);
  const users = [
    ['Aarav Mehta', 'aarav@reloop.demo', passwordHash, '9876543210', 'Bengaluru', 'ReLoop Campus', 88, true],
    ['Nisha Rao', 'nisha@reloop.demo', passwordHash, '9876501234', 'Bengaluru', 'ReLoop Campus', 93, true],
    ['Kabir Shah', 'kabir@reloop.demo', passwordHash, '9988776655', 'Mysuru', 'Open Community', 78, false]
  ];
  for (const user of users) {
    await pool.query(
      `INSERT INTO users (full_name,email,password_hash,phone,city,college,trust_score,is_verified)
       VALUES (?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE full_name=VALUES(full_name),city=VALUES(city),college=VALUES(college),status='ACTIVE'`, user
    );
  }
  const [userRows] = await pool.query("SELECT id,email FROM users WHERE email IN ('aarav@reloop.demo','nisha@reloop.demo','kabir@reloop.demo')");
  const ids = Object.fromEntries(userRows.map(u => [u.email, u.id]));
  const [cats] = await pool.query('SELECT id,name FROM categories');
  const category = Object.fromEntries(cats.map(c => [c.name, c.id]));
  const products = [
    [ids['aarav@reloop.demo'], category['Electronics'], 'Sony WH-1000XM4 Headphones', 'Premium noise-cancelling headphones in excellent working condition. Includes charging cable and carrying case.', 'EXCELLENT', 24990, 12900, 'BOTH', 1, 'Bengaluru', 'ReLoop Campus', 2024, JSON.stringify({'Working status':'Fully working','Visible damage':'Minor scratches','Accessories':'Cable and case','Repairs':'None'})],
    [ids['nisha@reloop.demo'], category['Books'], 'Data Science Reference Book Set', 'Four well-maintained textbooks covering Python, statistics, machine learning, and database systems.', 'GOOD', 4200, 1800, 'SELL', 1, 'Bengaluru', 'ReLoop Campus', 2025, JSON.stringify({'Working status':'Not applicable','Visible damage':'Minor notes','Accessories':'Four books','Repairs':'None'})],
    [ids['kabir@reloop.demo'], category['Sports Equipment'], 'Firefox Mountain Bicycle', 'Geared bicycle with recently serviced brakes. Suitable for campus and weekend rides.', 'GOOD', 18500, 8500, 'BOTH', 1, 'Mysuru', 'Open Community', 2023, JSON.stringify({'Working status':'Fully working','Visible damage':'Minor scratches','Accessories':'Bottle holder','Repairs':'Brake service'})],
    [ids['nisha@reloop.demo'], category['Mobile Phones'], 'OnePlus Nord 2', '128 GB phone with original charger. Battery and cameras work properly.', 'GOOD', 29999, 11900, 'SELL', 1, 'Bengaluru', 'ReLoop Campus', 2023, JSON.stringify({'Working status':'Fully working','Visible damage':'Minor scratches','Accessories':'Original charger','Repairs':'None'})],
    [ids['aarav@reloop.demo'], category['Furniture'], 'Minimal Study Desk', 'Compact wooden study desk with cable opening and lower storage shelf.', 'EXCELLENT', 6500, 3200, 'EXCHANGE', 1, 'Bengaluru', 'ReLoop Campus', 2025, JSON.stringify({'Working status':'Fully usable','Visible damage':'None','Accessories':'Assembly bolts','Repairs':'None'})]
  ];
  for (const p of products) {
    const [existing] = await pool.query('SELECT id FROM products WHERE seller_id=? AND name=?', [p[0], p[2]]);
    if (!existing.length) {
      await pool.query(
        `INSERT INTO products (seller_id,category_id,name,description,product_condition,original_price,asking_price,listing_type,negotiable,city,college,purchase_year,condition_details)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`, p
      );
    }
  }
  console.log('Demo data added. Demo user password: Demo@123');
  await pool.end();
}
main().catch(error => { console.error(error); process.exit(1); });
