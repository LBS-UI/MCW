-- Run this against the Cloudflare D1 database bound to your Worker.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  day_key TEXT NOT NULL,
  movie_id TEXT NOT NULL,
  title TEXT NOT NULL,
  show_date TEXT NOT NULL,
  show_time TEXT NOT NULL,
  qty INTEGER NOT NULL CHECK (qty BETWEEN 1 AND 30),
  ticket_type TEXT NOT NULL CHECK (ticket_type IN ('Standard', 'Snack Pack')),
  total INTEGER NOT NULL CHECK (total >= 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  deleted_at TEXT,
  deleted_by TEXT
);

CREATE INDEX IF NOT EXISTS idx_tickets_code_active ON tickets(code, deleted_at);
CREATE INDEX IF NOT EXISTS idx_tickets_day_movie_active ON tickets(day_key, movie_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_tickets_created_at ON tickets(created_at);
CREATE INDEX IF NOT EXISTS idx_tickets_deleted_at ON tickets(deleted_at);

-- Maintains the live seat count per day/movie. It is updated in the same D1 batch
-- as the corresponding ticket insert/delete/restore.
CREATE TABLE IF NOT EXISTS ticket_inventory (
  day_key TEXT NOT NULL,
  movie_id TEXT NOT NULL,
  sold INTEGER NOT NULL DEFAULT 0 CHECK (sold BETWEEN 0 AND 30),
  PRIMARY KEY (day_key, movie_id)
);

CREATE TABLE IF NOT EXISTS admin_audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  ticket_id INTEGER,
  ticket_code TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  details TEXT
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_created ON admin_audit_log(created_at);
