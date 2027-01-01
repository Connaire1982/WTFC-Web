-- Additive Play It tables for Pick the scorer, Fantasy Point and Matchday bingo.
-- Do not alter or drop existing tables.
-- Apply to a separate development database first:
--   wrangler d1 execute <DEV_DB_NAME> --local --file=migrations/0004_play_match_games.sql
--   wrangler d1 execute <DEV_DB_NAME> --remote --file=migrations/0004_play_match_games.sql
-- If this file is not applied yet, the earlier Play It games and tables keep working.

CREATE TABLE IF NOT EXISTS play_match_facts (
  match_id TEXT PRIMARY KEY,
  fixture_id INTEGER,
  facts_json TEXT NOT NULL,
  source TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS scorer_picks (
  player_id TEXT NOT NULL,
  match_id TEXT NOT NULL,
  player_name TEXT NOT NULL,
  points INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (player_id, match_id)
);

CREATE TABLE IF NOT EXISTS fantasy_squads (
  player_id TEXT PRIMARY KEY,
  players_json TEXT NOT NULL,
  captain TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS fantasy_locks (
  player_id TEXT NOT NULL,
  match_id TEXT NOT NULL,
  players_json TEXT NOT NULL,
  captain TEXT NOT NULL,
  points INTEGER,
  created_at TEXT NOT NULL,
  PRIMARY KEY (player_id, match_id)
);

CREATE TABLE IF NOT EXISTS fantasy_transfers (
  player_id TEXT NOT NULL,
  match_id TEXT NOT NULL,
  out_name TEXT NOT NULL,
  in_name TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS bingo_picks (
  player_id TEXT NOT NULL,
  match_id TEXT NOT NULL,
  events_json TEXT NOT NULL,
  points INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (player_id, match_id)
);

CREATE INDEX IF NOT EXISTS idx_scorer_match ON scorer_picks (match_id);
CREATE INDEX IF NOT EXISTS idx_fantasy_lock_match ON fantasy_locks (match_id);
CREATE INDEX IF NOT EXISTS idx_bingo_match ON bingo_picks (match_id);
