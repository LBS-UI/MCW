-- Run ONLY if movie_tickets already exists with qty CHECK (qty BETWEEN 1 AND 10).
-- This rebuild preserves existing ticket rows and soft-delete fields while allowing
-- the current page's maximum order quantity of 30.
PRAGMA foreign_keys=OFF;
BEGIN TRANSACTION;
CREATE TABLE movie_tickets_new (
  code TEXT PRIMARY KEY,
  day_key TEXT NOT NULL,
  movie_id TEXT NOT NULL,
  title TEXT NOT NULL,
  show_date TEXT NOT NULL,
  show_time TEXT NOT NULL,
  qty INTEGER NOT NULL CHECK (qty BETWEEN 1 AND 30),
  ticket_type TEXT NOT NULL,
  total INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  deleted_at TEXT,
  deleted_by TEXT
);
INSERT INTO movie_tickets_new
  (code, day_key, movie_id, title, show_date, show_time, qty, ticket_type, total, created_at, deleted_at, deleted_by)
SELECT code, day_key, movie_id, title, show_date, show_time, qty, ticket_type, total, created_at, deleted_at, deleted_by
FROM movie_tickets;
DROP TABLE movie_tickets;
ALTER TABLE movie_tickets_new RENAME TO movie_tickets;
CREATE INDEX IF NOT EXISTS idx_movie_tickets_show
  ON movie_tickets(day_key, movie_id, deleted_at);
COMMIT;
PRAGMA foreign_keys=ON;
