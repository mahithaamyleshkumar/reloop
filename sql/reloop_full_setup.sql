CREATE DATABASE IF NOT EXISTS reloop_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE reloop_db;
SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

DROP TABLE IF EXISTS audit_logs;
DROP TABLE IF EXISTS admin_actions;
DROP TABLE IF EXISTS reports;
DROP TABLE IF EXISTS notifications;
DROP TABLE IF EXISTS reviews;
DROP TABLE IF EXISTS demo_payments;
DROP TABLE IF EXISTS transactions;
DROP TABLE IF EXISTS messages;
DROP TABLE IF EXISTS conversations;
DROP TABLE IF EXISTS exchange_history;
DROP TABLE IF EXISTS exchange_requests;
DROP TABLE IF EXISTS purchase_requests;
DROP TABLE IF EXISTS product_views;
DROP TABLE IF EXISTS wishlists;
DROP TABLE IF EXISTS product_images;
DROP TABLE IF EXISTS products;
DROP TABLE IF EXISTS categories;
DROP TABLE IF EXISTS blocked_users;
DROP TABLE IF EXISTS password_reset_tokens;
DROP TABLE IF EXISTS users;

CREATE TABLE users (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(100) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  phone VARCHAR(20),
  avatar_url VARCHAR(500),
  city VARCHAR(100),
  college VARCHAR(160),
  role ENUM('USER','ADMIN') NOT NULL DEFAULT 'USER',
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  trust_score TINYINT UNSIGNED NOT NULL DEFAULT 50,
  status ENUM('ACTIVE','SUSPENDED','DEACTIVATED') NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_users_city (city),
  INDEX idx_users_status (status)
) ENGINE=InnoDB;

CREATE TABLE password_reset_tokens (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_reset_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_reset_expiry (expires_at, used_at)
) ENGINE=InnoDB;

CREATE TABLE blocked_users (
  user_id BIGINT UNSIGNED NOT NULL,
  blocked_user_id BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, blocked_user_id),
  CONSTRAINT fk_block_owner FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_block_target FOREIGN KEY (blocked_user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT chk_no_self_block CHECK (user_id <> blocked_user_id)
) ENGINE=InnoDB;

CREATE TABLE categories (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL UNIQUE,
  icon VARCHAR(30),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE products (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  seller_id BIGINT UNSIGNED NOT NULL,
  category_id INT UNSIGNED NOT NULL,
  name VARCHAR(160) NOT NULL,
  description TEXT NOT NULL,
  product_condition ENUM('LIKE_NEW','EXCELLENT','GOOD','FAIR','NEEDS_REPAIR') NOT NULL,
  original_price DECIMAL(12,2) NOT NULL,
  asking_price DECIMAL(12,2) NOT NULL,
  listing_type ENUM('SELL','EXCHANGE','BOTH') NOT NULL DEFAULT 'BOTH',
  negotiable BOOLEAN NOT NULL DEFAULT TRUE,
  city VARCHAR(100) NOT NULL,
  college VARCHAR(160),
  purchase_year SMALLINT UNSIGNED,
  condition_details JSON,
  status ENUM('PENDING_APPROVAL','AVAILABLE','RESERVED','SOLD','EXCHANGED','HIDDEN','REJECTED') NOT NULL DEFAULT 'AVAILABLE',
  view_count INT UNSIGNED NOT NULL DEFAULT 0,
  reservation_until DATETIME,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_products_seller FOREIGN KEY (seller_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_products_category FOREIGN KEY (category_id) REFERENCES categories(id),
  CONSTRAINT chk_product_prices CHECK (original_price >= 0 AND asking_price >= 0),
  INDEX idx_products_search (name, city),
  INDEX idx_products_filters (category_id, product_condition, status, asking_price),
  INDEX idx_products_seller (seller_id)
) ENGINE=InnoDB;

CREATE TABLE product_images (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_id BIGINT UNSIGNED NOT NULL,
  image_url VARCHAR(500) NOT NULL,
  sort_order TINYINT UNSIGNED NOT NULL DEFAULT 0,
  CONSTRAINT fk_images_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  INDEX idx_images_product (product_id)
) ENGINE=InnoDB;

CREATE TABLE wishlists (
  user_id BIGINT UNSIGNED NOT NULL,
  product_id BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, product_id),
  CONSTRAINT fk_wishlist_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_wishlist_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE product_views (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NULL,
  viewed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_views_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  CONSTRAINT fk_views_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_views_product_date (product_id, viewed_at)
) ENGINE=InnoDB;

CREATE TABLE purchase_requests (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_id BIGINT UNSIGNED NOT NULL,
  buyer_id BIGINT UNSIGNED NOT NULL,
  offered_price DECIMAL(12,2) NOT NULL,
  message VARCHAR(500),
  status ENUM('PENDING','ACCEPTED','REJECTED','CANCELLED','EXPIRED') NOT NULL DEFAULT 'PENDING',
  expires_at DATETIME,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_purchase_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  CONSTRAINT fk_purchase_buyer FOREIGN KEY (buyer_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_purchase_buyer (buyer_id, status),
  INDEX idx_purchase_product (product_id, status)
) ENGINE=InnoDB;

CREATE TABLE exchange_requests (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  requested_product_id BIGINT UNSIGNED NOT NULL,
  requester_id BIGINT UNSIGNED NOT NULL,
  offered_product_id BIGINT UNSIGNED NOT NULL,
  additional_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  message VARCHAR(500),
  compatibility_score TINYINT UNSIGNED NOT NULL DEFAULT 0,
  status ENUM('PENDING','ACCEPTED','REJECTED','COUNTERED','CANCELLED','COMPLETED','EXPIRED') NOT NULL DEFAULT 'PENDING',
  expiry_date DATETIME NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_exchange_requested FOREIGN KEY (requested_product_id) REFERENCES products(id) ON DELETE CASCADE,
  CONSTRAINT fk_exchange_requester FOREIGN KEY (requester_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_exchange_offered FOREIGN KEY (offered_product_id) REFERENCES products(id) ON DELETE CASCADE,
  INDEX idx_exchange_requester (requester_id, status),
  INDEX idx_exchange_requested (requested_product_id, status)
) ENGINE=InnoDB;

CREATE TABLE exchange_history (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  exchange_request_id BIGINT UNSIGNED NOT NULL,
  action_by BIGINT UNSIGNED NOT NULL,
  action_type ENUM('CREATED','COUNTERED','ACCEPTED','REJECTED','CANCELLED') NOT NULL,
  offered_product_id BIGINT UNSIGNED,
  additional_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  note VARCHAR(500),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_history_exchange FOREIGN KEY (exchange_request_id) REFERENCES exchange_requests(id) ON DELETE CASCADE,
  CONSTRAINT fk_history_user FOREIGN KEY (action_by) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_history_product FOREIGN KEY (offered_product_id) REFERENCES products(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE conversations (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_id BIGINT UNSIGNED NOT NULL,
  buyer_id BIGINT UNSIGNED NOT NULL,
  seller_id BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_conversation (product_id, buyer_id, seller_id),
  CONSTRAINT fk_conversation_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  CONSTRAINT fk_conversation_buyer FOREIGN KEY (buyer_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_conversation_seller FOREIGN KEY (seller_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE messages (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  conversation_id BIGINT UNSIGNED NOT NULL,
  sender_id BIGINT UNSIGNED NOT NULL,
  message_text TEXT NULL,
  attachment_url VARCHAR(500) NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_message_conversation FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
  CONSTRAINT fk_message_sender FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_messages_conversation (conversation_id, created_at)
) ENGINE=InnoDB;

CREATE TABLE transactions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_id BIGINT UNSIGNED NOT NULL,
  buyer_id BIGINT UNSIGNED NOT NULL,
  seller_id BIGINT UNSIGNED NOT NULL,
  exchange_request_id BIGINT UNSIGNED NULL,
  purchase_request_id BIGINT UNSIGNED NULL,
  transaction_type ENUM('PURCHASE','EXCHANGE') NOT NULL,
  final_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  payment_method ENUM('DEMO_CARD','DEMO_UPI','CASH_ON_PICKUP','NOT_APPLICABLE') NOT NULL DEFAULT 'NOT_APPLICABLE',
  payment_status ENUM('PENDING','PAID','FAILED','NOT_REQUIRED') NOT NULL DEFAULT 'PENDING',
  delivery_method ENUM('LOCAL_PICKUP','MEETUP','DEMO_DELIVERY') NOT NULL DEFAULT 'LOCAL_PICKUP',
  status ENUM('RESERVED','PAYMENT_PENDING','MEETING_SCHEDULED','HANDOVER_PENDING','COMPLETED','CANCELLED','DISPUTED') NOT NULL DEFAULT 'RESERVED',
  handover_code VARCHAR(20) NOT NULL UNIQUE,
  buyer_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  seller_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  completed_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_transaction_product FOREIGN KEY (product_id) REFERENCES products(id),
  CONSTRAINT fk_transaction_buyer FOREIGN KEY (buyer_id) REFERENCES users(id),
  CONSTRAINT fk_transaction_seller FOREIGN KEY (seller_id) REFERENCES users(id),
  CONSTRAINT fk_transaction_exchange FOREIGN KEY (exchange_request_id) REFERENCES exchange_requests(id) ON DELETE SET NULL,
  CONSTRAINT fk_transaction_purchase FOREIGN KEY (purchase_request_id) REFERENCES purchase_requests(id) ON DELETE SET NULL,
  INDEX idx_transactions_user (buyer_id, seller_id, status)
) ENGINE=InnoDB;

CREATE TABLE demo_payments (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  transaction_id BIGINT UNSIGNED NOT NULL,
  payer_id BIGINT UNSIGNED NOT NULL,
  amount DECIMAL(12,2) NOT NULL,
  method ENUM('DEMO_CARD','DEMO_UPI') NOT NULL,
  reference_number VARCHAR(60) NOT NULL UNIQUE,
  status ENUM('SUCCESS','FAILED') NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_payment_transaction FOREIGN KEY (transaction_id) REFERENCES transactions(id) ON DELETE CASCADE,
  CONSTRAINT fk_payment_payer FOREIGN KEY (payer_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE reviews (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  transaction_id BIGINT UNSIGNED NOT NULL,
  reviewer_id BIGINT UNSIGNED NOT NULL,
  reviewed_user_id BIGINT UNSIGNED NOT NULL,
  rating TINYINT UNSIGNED NOT NULL,
  communication_rating TINYINT UNSIGNED NOT NULL,
  accuracy_rating TINYINT UNSIGNED NOT NULL,
  review_text VARCHAR(1000),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_review (transaction_id, reviewer_id),
  CONSTRAINT fk_review_transaction FOREIGN KEY (transaction_id) REFERENCES transactions(id) ON DELETE CASCADE,
  CONSTRAINT fk_review_reviewer FOREIGN KEY (reviewer_id) REFERENCES users(id),
  CONSTRAINT fk_review_target FOREIGN KEY (reviewed_user_id) REFERENCES users(id),
  CONSTRAINT chk_review_rating CHECK (rating BETWEEN 1 AND 5 AND communication_rating BETWEEN 1 AND 5 AND accuracy_rating BETWEEN 1 AND 5)
) ENGINE=InnoDB;

CREATE TABLE notifications (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  type VARCHAR(50) NOT NULL,
  title VARCHAR(160) NOT NULL,
  message VARCHAR(500) NOT NULL,
  link_url VARCHAR(500),
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_notification_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_notifications_user (user_id, is_read, created_at)
) ENGINE=InnoDB;

CREATE TABLE reports (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reporter_id BIGINT UNSIGNED NOT NULL,
  reported_user_id BIGINT UNSIGNED NULL,
  product_id BIGINT UNSIGNED NULL,
  reason ENUM('FAKE_PRODUCT','MISLEADING_DESCRIPTION','DUPLICATE_LISTING','PROHIBITED_ITEM','ABUSIVE_MESSAGE','FRAUD','PAYMENT_ISSUE','CONDITION_MISMATCH','OTHER') NOT NULL,
  details VARCHAR(1500) NOT NULL,
  status ENUM('OPEN','INVESTIGATING','RESOLVED','DISMISSED') NOT NULL DEFAULT 'OPEN',
  resolution_note VARCHAR(1000),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_report_reporter FOREIGN KEY (reporter_id) REFERENCES users(id),
  CONSTRAINT fk_report_user FOREIGN KEY (reported_user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_report_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL,
  INDEX idx_reports_status (status, created_at)
) ENGINE=InnoDB;

CREATE TABLE admin_actions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  admin_id BIGINT UNSIGNED NOT NULL,
  action_type VARCHAR(80) NOT NULL,
  target_type VARCHAR(40) NOT NULL,
  target_id BIGINT UNSIGNED NOT NULL,
  note VARCHAR(1000),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_admin_action_user FOREIGN KEY (admin_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE audit_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NULL,
  action VARCHAR(100) NOT NULL,
  entity_type VARCHAR(60),
  entity_id BIGINT UNSIGNED,
  metadata JSON,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_audit_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_audit_entity (entity_type, entity_id)
) ENGINE=InnoDB;

SET FOREIGN_KEY_CHECKS = 1;

CREATE OR REPLACE VIEW available_product_catalog AS
SELECT p.id, p.name, p.asking_price, p.product_condition, p.listing_type, p.city,
       p.college, p.created_at, c.name AS category_name, u.full_name AS seller_name,
       u.trust_score
FROM products p
JOIN categories c ON c.id = p.category_id
JOIN users u ON u.id = p.seller_id
WHERE p.status = 'AVAILABLE' AND u.status = 'ACTIVE' AND c.is_active = TRUE;






DROP TRIGGER IF EXISTS trg_product_created;
CREATE TRIGGER trg_product_created
AFTER INSERT ON products
FOR EACH ROW
INSERT INTO audit_logs (user_id, action, entity_type, entity_id, metadata)
VALUES (NEW.seller_id, 'PRODUCT_LISTED_TRIGGER', 'PRODUCT', NEW.id, JSON_OBJECT('name', NEW.name));

DROP PROCEDURE IF EXISTS GetUserMarketplaceSummary;
CREATE PROCEDURE GetUserMarketplaceSummary(IN p_user_id BIGINT UNSIGNED)
SELECT
  (SELECT COUNT(*) FROM products WHERE seller_id=p_user_id) AS total_listings,
  (SELECT COUNT(*) FROM wishlists WHERE user_id=p_user_id) AS saved_items,
  (SELECT COUNT(*) FROM transactions WHERE (buyer_id=p_user_id OR seller_id=p_user_id) AND status='COMPLETED') AS completed_transactions,
  (SELECT trust_score FROM users WHERE id=p_user_id) AS trust_score;
INSERT IGNORE INTO categories (name, icon) VALUES
('Electronics', '💻'),
('Mobile Phones', '📱'),
('Books', '📚'),
('Furniture', '🪑'),
('Fashion', '👗'),
('Home Appliances', '🏠'),
('Sports Equipment', '🏸'),
('Vehicles & Accessories', '🚲'),
('Musical Instruments', '🎸'),
('Stationery', '✏️'),
('Collectibles', '🧸'),
('Other', '📦');

INSERT INTO users (full_name,email,password_hash,role,is_verified,trust_score) VALUES ('ReLoop Administrator','admin@reloop.local','$2b$12$Kow4gdJrEQ8ZreybVtAh8.mJcpxJDKXcJZB1TRUGtrFKqmVgnXapu','ADMIN',TRUE,100) ON DUPLICATE KEY UPDATE password_hash=VALUES(password_hash),role='ADMIN',status='ACTIVE';
