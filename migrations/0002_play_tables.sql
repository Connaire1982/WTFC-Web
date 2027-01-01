-- Additive Play It league-table helpers for the FANS (wtfc-fans) D1 database.
-- Do not alter or drop existing tables, including signups and the 0001 Play It tables.
-- Apply to a separate development database first:
--   wrangler d1 execute <DEV_DB_NAME> --local --file=migrations/0002_play_tables.sql
--   wrangler d1 execute <DEV_DB_NAME> --remote --file=migrations/0002_play_tables.sql
-- If this file is not applied yet, /play/tables still works from the 0001 tables.

CREATE TABLE IF NOT EXISTS play_table_cache (
  cache_key TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_puzzle_player ON puzzle_results (player_id);
CREATE INDEX IF NOT EXISTS idx_predictions_player ON predictions (player_id);
CREATE INDEX IF NOT EXISTS idx_manager_player ON manager_picks (player_id);
