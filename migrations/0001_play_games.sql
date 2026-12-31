-- Additive Play It tables for the FANS (wtfc-fans) D1 database.
-- Do not alter or drop the existing signups table.
-- Apply to a separate development database first:
--   wrangler d1 execute <DEV_DB_NAME> --local --file=migrations/0001_play_games.sql
--   wrangler d1 execute <DEV_DB_NAME> --remote --file=migrations/0001_play_games.sql

CREATE TABLE IF NOT EXISTS play_players (
  player_id TEXT PRIMARY KEY,
  nickname TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS play_rate (
  ip_hash TEXT NOT NULL,
  bucket TEXT NOT NULL,
  hits INTEGER NOT NULL,
  PRIMARY KEY (ip_hash, bucket)
);

CREATE TABLE IF NOT EXISTS puzzle_results (
  player_id TEXT NOT NULL,
  puzzle_date TEXT NOT NULL,
  solved INTEGER NOT NULL,
  attempts INTEGER NOT NULL,
  streak INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (player_id, puzzle_date)
);

CREATE TABLE IF NOT EXISTS predictions (
  player_id TEXT NOT NULL,
  match_id TEXT NOT NULL,
  home_goals INTEGER NOT NULL,
  away_goals INTEGER NOT NULL,
  points INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (player_id, match_id)
);

CREATE TABLE IF NOT EXISTS motm_votes (
  player_id TEXT NOT NULL,
  match_id TEXT NOT NULL,
  player_name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (player_id, match_id)
);

CREATE TABLE IF NOT EXISTS manager_picks (
  player_id TEXT NOT NULL,
  match_id TEXT NOT NULL,
  formation TEXT NOT NULL,
  picks_json TEXT NOT NULL,
  hits INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (player_id, match_id)
);

CREATE INDEX IF NOT EXISTS idx_predictions_match ON predictions (match_id);
CREATE INDEX IF NOT EXISTS idx_motm_match ON motm_votes (match_id);
CREATE INDEX IF NOT EXISTS idx_manager_match ON manager_picks (match_id);
CREATE INDEX IF NOT EXISTS idx_puzzle_date ON puzzle_results (puzzle_date);
