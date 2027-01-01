-- Additive check-in token expiry, unsubscribe mail flag, and query indexes.
-- Do not alter or drop existing tables.
-- Apply to a separate development database first:
--   wrangler d1 execute <DEV_DB_NAME> --local --file=migrations/0011_checkin_perf.sql
--   wrangler d1 execute <DEV_DB_NAME> --remote --file=migrations/0011_checkin_perf.sql

ALTER TABLE checkin_codes ADD COLUMN expires_at TEXT;

ALTER TABLE signup_meta ADD COLUMN unsubscribe_mailed_at TEXT;

CREATE INDEX IF NOT EXISTS idx_predictions_created ON predictions (created_at);
CREATE INDEX IF NOT EXISTS idx_manager_created ON manager_picks (created_at);
CREATE INDEX IF NOT EXISTS idx_scorer_created ON scorer_picks (created_at);
CREATE INDEX IF NOT EXISTS idx_bingo_created ON bingo_picks (created_at);
CREATE INDEX IF NOT EXISTS idx_fantasy_updated ON fantasy_squads (updated_at);
CREATE INDEX IF NOT EXISTS idx_predictions_unscored ON predictions (points);
CREATE INDEX IF NOT EXISTS idx_manager_unscored ON manager_picks (hits);
CREATE INDEX IF NOT EXISTS idx_wallet_player ON play_wallet (player_id);
