# ReLoop

**ReLoop** is a complete DBMS project for a **Second-Hand Goods Exchange Management System**. It supports direct purchases, item exchanges, counter-offers, real-time chat, demo payments, transaction tracking, verified reviews, complaints, notifications, administrator moderation, and sustainability insights.

## Selected Technology Stack

- Frontend: HTML5, CSS3, JavaScript
- UI design: custom dark premium responsive interface
- Backend: Node.js and Express.js
- Database: MySQL 8+
- Authentication: JWT stored in an HTTP-only cookie
- Password hashing: bcryptjs
- Real-time chat: Socket.IO
- Image upload: Multer
- QR handover: QRCode
- Development tools: VS Code, MySQL Workbench, Postman, Git

## Main Features

### Core

- Registration, login, logout, profile update, password change, and demo password recovery
- Buyer, seller, and administrator roles
- Product listing with five images and category-specific condition details
- Search, filters, sorting, city and campus/community mode
- Wishlist and product comparison
- Purchase requests and seller approval
- Exchange offers, compatibility score, counter-offers, expiry, acceptance and rejection
- Product-linked real-time conversations with saved messages, image attachments, blocking, and reporting
- Demo UPI/card payment records
- Reservation expiry and transaction status tracking
- QR/code-based two-sided handover confirmation
- Reviews restricted to completed transactions
- Wishlist price-change alerts, similar-listing notifications, reports, moderation and audit logs
- Administrator statistics, users, listings, reports and actions

### Standout

- Formula-based exchange compatibility score
- Dynamic user trust score
- Smart price suggestion range
- Product comparison
- Similar-product recommendations
- College/community marketplace filter
- Reservation expiry service
- Sustainability dashboard with clearly labelled estimates

## DBMS Concepts Demonstrated

- Primary and foreign keys
- One-to-many and many-to-many relationships
- Unique, check and default constraints
- Normalization-oriented schema
- Joins, nested subqueries and aggregate functions
- Composite and search indexes
- SQL view: `available_product_catalog`
- SQL trigger: `trg_product_created`
- Stored procedure: `GetUserMarketplaceSummary`
- Application database transactions with commit and rollback
- Audit logs and administrator action history

## Requirements

1. Node.js 18 or newer
2. MySQL Server 8 or newer
3. MySQL Workbench, recommended
4. VS Code, recommended

## Installation

### 1. Open the project

```bash
cd reloop
```

### 2. Install packages

```bash
npm install
```

### 3. Configure environment variables

Copy `.env.example` to `.env`:

```bash
copy .env.example .env
```

On macOS or Linux:

```bash
cp .env.example .env
```

Edit `.env` and enter your MySQL password. Also replace `JWT_SECRET` with a long private value.

### 4. Create the database and administrator

```bash
npm run db:init
```

This command creates `reloop_db`, all tables, constraints, indexes, views, the trigger, the stored procedure, categories, and the administrator account.

Default administrator values come from `.env.example`:

- Email: `admin@reloop.local`
- Password: `Admin@123`

Change these values before initializing the database for a final submission.


### MySQL Workbench alternative

Instead of running `npm run db:init`, open and execute:

```text
sql/reloop_full_setup.sql
```

This creates the database, tables, view, trigger, stored procedure, categories, and a default administrator account. Then ensure the same database settings are present in `.env`.

### Windows helper files

- Double-click `install-windows.bat` to install Node packages and create `.env`.
- Edit `.env`, initialize the database, and then double-click `start-windows.bat`.

### 5. Add optional demonstration records

```bash
npm run db:demo
```

Demo users:

- `aarav@reloop.demo`
- `nisha@reloop.demo`
- `kabir@reloop.demo`

Password for all demo users: `Demo@123`

### 6. Run ReLoop

```bash
npm run dev
```

or:

```bash
npm start
```

Open:

```text
http://localhost:3000
```

## Useful URLs

- Home: `/`
- Marketplace: `/marketplace.html`
- Register: `/register.html`
- Login: `/login.html`
- User dashboard: `/dashboard.html`
- Add product: `/add-product.html`
- Messages: `/chat.html`
- Demo payment: `/payment.html?transaction=1`
- Administrator console: `/admin.html`
- Health check: `/api/health`

## Folder Structure

```text
reloop/
├── config/                MySQL connection pool
├── middleware/            Authentication and admin authorization
├── routes/                REST API route modules
├── scripts/               Database initialization and demo seeding
├── sql/                   Schema and category seed
├── utils/                 Price, trust and compatibility formulas
├── public/
│   ├── css/               Dark premium styling
│   ├── js/                Frontend page logic
│   ├── uploads/           Uploaded product images
│   └── *.html             Website pages
├── .env.example
├── package.json
├── server.js
└── README.md
```

## Demonstration Flow

1. Run `npm run db:init` and `npm run db:demo`.
2. Login as Aarav and list a new product.
3. Login as Nisha in another browser or incognito window.
4. Open Aarav's product and send an exchange or purchase request.
5. Start a real-time chat.
6. Login as Aarav and accept the request.
7. For purchases, login as the buyer and complete the demo payment.
8. Both users open the QR handover page and confirm the code.
9. Submit verified reviews.
10. Login as administrator to show analytics, reports, moderation and audit records.

## Security Notes

- Passwords are hashed, never stored as plain text.
- JWT sessions use HTTP-only cookies.
- Parameterized SQL queries reduce SQL injection risk.
- User and administrator routes enforce authorization.
- Product uploads accept JPEG, PNG and WebP files up to 5 MB each.
- Demo payment does not contact any real payment provider and does not collect real money.

## Academic Notes

The sustainability values and price suggestions are project estimates. They should be described as formula-based decision-support features, not scientific or financial guarantees.
