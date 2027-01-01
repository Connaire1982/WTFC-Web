-- Additive loyalty wallet, ledger and badges for the FANS D1 database.
-- Do not alter or drop existing tables, including signups.
-- Apply to a separate development database first:
--   wrangler d1 execute <DEV_DB_NAME> --local --file=migrations/0006_loyalty.sql
--   wrangler d1 execute <DEV_DB_NAME> --remote --file=migrations/0006_loyalty.sql
-- If this file is not applied yet, Play It games and tables keep working.

CREATE TABLE IF NOT EXISTS play_wallet (
  player_id TEXT PRIMARY KEY,
  points INTEGER NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS play_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  source TEXT NOT NULL,
  points INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS play_player_badges (
  player_id TEXT NOT NULL,
  badge_id TEXT NOT NULL,
  awarded_at TEXT NOT NULL,
  PRIMARY KEY (player_id, badge_id)
);

CREATE TABLE IF NOT EXISTS play_player_shares (
  player_id TEXT PRIMARY KEY,
  first_shared_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ledger_player ON play_ledger (player_id);
CREATE INDEX IF NOT EXISTS idx_badges_player ON play_player_badges (player_id);
