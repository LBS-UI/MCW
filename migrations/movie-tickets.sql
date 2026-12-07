CREATE TABLE IF NOT EXISTS movie_tickets (
  code TEXT PRIMARY KEY,
  day_key TEXT NOT NULL,
  movie_id TEXT NOT NULL,
  title TEXT NOT NULL,
  show_date TEXT NOT NULL,
  show_time TEXT NOT NULL,
  qty INTEGER NOT NULL,
  ticket_type TEXT NOT NULL,
  total INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS movie_tickets_show_idx ON movie_tickets(day_key, movie_id);
