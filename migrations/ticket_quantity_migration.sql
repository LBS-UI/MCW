-- D1 Studio-compatible migration: change movie_tickets.qty from 1..10 to 1..30.
-- IMPORTANT:
-- 1) Back up/export your D1 database first.
-- 2) Confirm movie_tickets has deleted_at and deleted_by columns.
-- 3) Run each numbered section separately in D1 Studio, in order.
-- 4) Do not run this if the table already allows qty up to 30.
-- This intentionally avoids BEGIN/COMMIT and PRAGMA foreign_keys because
-- D1 Studio manages SQL execution/transactions itself.

-- PRE-CHECK (run first; confirm the expected columns exist):
-- PRAGMA table_info(movie_tickets);
-- SELECT COUNT(*) AS existing_rows, COALESCE(MAX(qty), 0) AS current_max_qty FROM movie_tickets;

-- STEP 1: Create the replacement table.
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

-- STEP 2: Copy every existing ticket row into the replacement table.
INSERT INTO movie_tickets_new
  (code, day_key, movie_id, title, show_date, show_time, qty, ticket_type, total, created_at, deleted_at, deleted_by)
SELECT
  code, day_key, movie_id, title, show_date, show_time, qty, ticket_type, total, created_at, deleted_at, deleted_by
FROM movie_tickets;

-- STEP 3: Verify the copy BEFORE dropping the old table.
-- The two row counts should match. If they do not, STOP and do not continue.
SELECT
  (SELECT COUNT(*) FROM movie_tickets) AS old_rows,
  (SELECT COUNT(*) FROM movie_tickets_new) AS copied_rows;

-- STEP 4: Only after confirming old_rows = copied_rows, remove the old table.
DROP TABLE movie_tickets;

-- STEP 5: Give the replacement table its original name.
ALTER TABLE movie_tickets_new RENAME TO movie_tickets;

-- STEP 6: Recreate the lookup index.
CREATE INDEX IF NOT EXISTS idx_movie_tickets_show
  ON movie_tickets(day_key, movie_id, deleted_at);

-- FINAL CHECK:
-- PRAGMA table_info(movie_tickets);
-- SELECT COUNT(*) AS ticket_rows, COALESCE(MAX(qty), 0) AS max_qty FROM movie_tickets;
