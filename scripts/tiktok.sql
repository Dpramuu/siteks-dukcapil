CREATE TABLE IF NOT EXISTS tiktok_connections (
 account_key CHAR(32) PRIMARY KEY,
 user_id CHAR(36) NOT NULL,
 credentials TEXT NOT NULL,
 FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
