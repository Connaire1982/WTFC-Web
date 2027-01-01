-- Additive matchday QR check-in tables.
-- Do not alter or drop existing tables.
-- Apply to a separate development database first:
--   wrangler d1 execute <DEV_DB_NAME> --local --file=migrations/0008_checkin.sql
--   wrangler d1 execute <DEV_DB_NAME> --remote --file=migrations/0008_checkin.sql

CREATE TABLE IF NOT EXISTS checkin_codes (
  match_id TEXT PRIMARY KEY,
  token TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  token_hint TEXT NOT NULL,
  rotate_nonce TEXT NOT NULL,
  rotated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS checkin_stamps (
  player_id TEXT NOT NULL,
  match_id TEXT NOT NULL,
  stamped_at TEXT NOT NULL,
  PRIMARY KEY (player_id, match_id)
);

CREATE INDEX IF NOT EXISTS idx_checkin_match ON checkin_stamps (match_id);
