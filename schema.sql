CREATE TABLE IF NOT EXISTS islet_daily_traffic (
  day DATE PRIMARY KEY,
  page_views BIGINT UNSIGNED NOT NULL DEFAULT 0,
  download_requests BIGINT UNSIGNED NOT NULL DEFAULT 0
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS islet_orders (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  mode ENUM('test','live') NOT NULL,
  email VARCHAR(254) NOT NULL,
  device_id CHAR(35) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  amount INT UNSIGNED NOT NULL,
  currency CHAR(3) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  session_id VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin UNIQUE,
  payment_id VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin UNIQUE,
  license_key VARCHAR(2048) CHARACTER SET ascii COLLATE ascii_bin,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  paid_at DATETIME(3),
  INDEX (mode, created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS islet_license_mail (
  order_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  sender VARCHAR(320) NOT NULL,
  recipient VARCHAR(254) NOT NULL,
  status ENUM('pending','sent','review') NOT NULL DEFAULT 'pending',
  attempts INT UNSIGNED NOT NULL DEFAULT 0,
  first_attempt_at DATETIME(3),
  next_attempt_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  provider_id VARCHAR(128),
  last_error VARCHAR(160),
  CONSTRAINT islet_mail_order FOREIGN KEY (order_id) REFERENCES islet_orders (id),
  INDEX (status, next_attempt_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS islet_checkout_access (
  order_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  browser_hash BINARY(32) NOT NULL,
  CONSTRAINT islet_checkout_order FOREIGN KEY (order_id) REFERENCES islet_orders (id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS islet_online_licenses (
  key_hash BINARY(32) PRIMARY KEY,
  mode ENUM('test','live') NOT NULL,
  order_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin UNIQUE,
  device_id CHAR(35) CHARACTER SET ascii COLLATE ascii_bin,
  activated_at DATETIME(3),
  checked_at DATETIME(3),
  revoked_at DATETIME(3),
  CONSTRAINT islet_online_order FOREIGN KEY (order_id) REFERENCES islet_orders (id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS islet_license_devices (
  key_hash BINARY(32) NOT NULL,
  device_id CHAR(35) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  activated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (key_hash, device_id),
  CONSTRAINT islet_device_license FOREIGN KEY (key_hash) REFERENCES islet_online_licenses (key_hash)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS islet_support_messages (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(254) NOT NULL,
  subject VARCHAR(120) NOT NULL,
  message TEXT NOT NULL,
  created_at DATETIME(3) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
