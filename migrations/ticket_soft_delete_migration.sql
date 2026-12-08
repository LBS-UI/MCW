-- Run ONCE against the existing multimedia D1 database.
-- Cloudflare D1/SQLite does not support ADD COLUMN IF NOT EXISTS consistently,
-- so do not rerun after the columns have been added.
ALTER TABLE movie_tickets ADD COLUMN deleted_at TEXT;
ALTER TABLE movie_tickets ADD COLUMN deleted_by TEXT;

CREATE TABLE IF NOT EXISTS movie_ticket_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket_code TEXT NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  created_at TEXT NOT NULL,
  detail TEXT
);

CREATE INDEX IF NOT EXISTS idx_movie_tickets_active_stock
  ON movie_tickets(day_key, movie_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_movie_tickets_created
  ON movie_tickets(created_at);
CREATE INDEX IF NOT EXISTS idx_movie_ticket_audit_created
  ON movie_ticket_audit(created_at);
