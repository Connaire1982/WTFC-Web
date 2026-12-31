-- Additive Play It sponsor-stats counters for the FANS (wtfc-fans) D1 database.
-- Do not alter or drop existing tables.
-- Page-view and share counters store no IP address, cookie or player id.
-- Apply to a separate development database first:
--   wrangler d1 execute <DEV_DB_NAME> --local --file=migrations/0003_play_stats.sql
--   wrangler d1 execute <DEV_DB_NAME> --remote --file=migrations/0003_play_stats.sql
-- If this file is not applied yet, games and tables keep working. /play/stats shows a friendly message.

CREATE TABLE IF NOT EXISTS play_page_views (
  view_date TEXT NOT NULL,
  path TEXT NOT NULL,
  views INTEGER NOT NULL,
  PRIMARY KEY (view_date, path)
);

CREATE TABLE IF NOT EXISTS play_share_events (
  event_date TEXT NOT NULL,
  kind TEXT NOT NULL,
  game TEXT NOT NULL,
  events INTEGER NOT NULL,
  PRIMARY KEY (event_date, kind, game)
);
