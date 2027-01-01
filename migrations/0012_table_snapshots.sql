-- Additive precomputed Play It table snapshots and score-run metadata.
-- Do not alter or drop existing tables.
-- Apply to a separate development database first:
--   wrangler d1 execute <DEV_DB_NAME> --local --file=migrations/0012_table_snapshots.sql
--   wrangler d1 execute <DEV_DB_NAME> --remote --file=migrations/0012_table_snapshots.sql

CREATE TABLE IF NOT EXISTS play_table_snapshots (
  scope TEXT NOT NULL,
  period TEXT NOT NULL,
  payload TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (scope, period)
);

CREATE TABLE IF NOT EXISTS play_player_game_points (
  player_id TEXT NOT NULL,
  scope TEXT NOT NULL,
  period TEXT NOT NULL,
  game TEXT NOT NULL,
  nickname TEXT NOT NULL,
  points INTEGER NOT NULL,
  played INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (player_id, scope, period, game)
);

CREATE TABLE IF NOT EXISTS play_score_runs (
  run_id TEXT PRIMARY KEY,
  scored_at TEXT NOT NULL,
  source TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_puzzle_date_player ON puzzle_results (puzzle_date, player_id);
CREATE INDEX IF NOT EXISTS idx_player_game_period ON play_player_game_points (scope, period, game, points);
