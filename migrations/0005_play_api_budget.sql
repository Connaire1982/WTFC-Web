-- Additive Play It tables for API-Football budget, cache and refresh lock.
-- Do not alter or drop existing tables.
-- Apply to a separate development database first:
--   wrangler d1 execute <DEV_DB_NAME> --local --file=migrations/0005_play_api_budget.sql
--   wrangler d1 execute <DEV_DB_NAME> --remote --file=migrations/0005_play_api_budget.sql

CREATE TABLE IF NOT EXISTS play_api_budget (
  day TEXT PRIMARY KEY,
  used INTEGER NOT NULL,
  backoff_until TEXT,
  failures INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS play_api_cache (
  cache_key TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS play_api_lock (
  lock_id TEXT PRIMARY KEY,
  locked_until TEXT NOT NULL
);
