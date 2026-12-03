CREATE TABLE IF NOT EXISTS instagram_publications (
  platform_id CHAR(36) PRIMARY KEY,
  account_id VARCHAR(32) NOT NULL,
  container_id VARCHAR(64),
  media_id VARCHAR(64),
  state ENUM('queued','publishing','done','review','draft_queued','draft_sent') NOT NULL DEFAULT 'queued',
  FOREIGN KEY (platform_id) REFERENCES schedule_platforms(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
