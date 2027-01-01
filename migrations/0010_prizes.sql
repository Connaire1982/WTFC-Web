-- Additive prize framework tables. Public prize UI stays off unless PRIZES_ENABLED is set.
-- Do not alter or drop existing tables.
-- Apply to a separate development database first:
--   wrangler d1 execute <DEV_DB_NAME> --local --file=migrations/0010_prizes.sql
--   wrangler d1 execute <DEV_DB_NAME> --remote --file=migrations/0010_prizes.sql

CREATE TABLE IF NOT EXISTS prize_entries (
  player_id TEXT NOT NULL,
  game TEXT NOT NULL,
  round_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (player_id, game, round_id)
);
