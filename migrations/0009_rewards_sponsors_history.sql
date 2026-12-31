-- Additive streak rewards, sponsor challenges and history quiz tables.
-- Do not alter or drop existing tables.
-- Apply to a separate development database first:
--   wrangler d1 execute <DEV_DB_NAME> --local --file=migrations/0009_rewards_sponsors_history.sql
--   wrangler d1 execute <DEV_DB_NAME> --remote --file=migrations/0009_rewards_sponsors_history.sql

CREATE TABLE IF NOT EXISTS shop_discount_pool (
  code TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  percent_off INTEGER NOT NULL,
  used_by TEXT,
  used_at TEXT
);

CREATE TABLE IF NOT EXISTS streak_rewards (
  player_id TEXT NOT NULL,
  milestone_id TEXT NOT NULL,
  code TEXT NOT NULL,
  issued_at TEXT NOT NULL,
  PRIMARY KEY (player_id, milestone_id)
);

CREATE TABLE IF NOT EXISTS sponsor_challenge_plays (
  challenge_id TEXT NOT NULL,
  player_id TEXT NOT NULL,
  game TEXT NOT NULL,
  beat INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (challenge_id, player_id)
);

CREATE TABLE IF NOT EXISTS history_quiz_results (
  player_id TEXT NOT NULL,
  round_id TEXT NOT NULL,
  score INTEGER NOT NULL,
  total INTEGER NOT NULL,
  answers_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (player_id, round_id)
);

CREATE INDEX IF NOT EXISTS idx_history_round ON history_quiz_results (round_id);
CREATE INDEX IF NOT EXISTS idx_sponsor_challenge ON sponsor_challenge_plays (challenge_id);
