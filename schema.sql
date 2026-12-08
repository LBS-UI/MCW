-- Fresh-install reference schema. Your current Worker creates movie_tickets
-- automatically. For an EXISTING table, use migrations/ticket_soft_delete_migration.sql.
CREATE TABLE IF NOT EXISTS movie_tickets (
  code TEXT PRIMARY KEY,
  day_key TEXT NOT NULL,
  movie_id TEXT NOT NULL,
  title TEXT NOT NULL,
  show_date TEXT NOT NULL,
  show_time TEXT NOT NULL,
  qty INTEGER NOT NULL CHECK (qty BETWEEN 1 AND 10),
  ticket_type TEXT NOT NULL,
  total INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  deleted_at TEXT,
  deleted_by TEXT
);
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
