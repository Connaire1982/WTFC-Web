-- One-off loyalty wallet and badge backfill for players who played before wallets existed.
-- Idempotent: existing wallet, ledger and badge rows are left unchanged.
-- Apply to a separate development database first:
--   wrangler d1 execute <DEV_DB_NAME> --local --file=migrations/0013_wallet_backfill.sql
--   wrangler d1 execute <DEV_DB_NAME> --remote --file=migrations/0013_wallet_backfill.sql
-- Uses the default Play It point values. POST /api/play/refresh and the scheduled job
-- also run the same backfill with the current CMS point values.

INSERT OR IGNORE INTO play_ledger (player_id, idempotency_key, source, points, created_at, updated_at)
SELECT player_id, 'puzzle:' || player_id || ':' || puzzle_date, 'puzzle',
  CASE WHEN solved = 1 THEN MAX(1 - ((attempts - 1) * 0), 1) + CASE WHEN streak > 0 AND (streak % 7) = 0 THEN 1 ELSE 0 END ELSE 0 END,
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM puzzle_results
WHERE player_id NOT IN (SELECT player_id FROM play_wallet);

INSERT OR IGNORE INTO play_ledger (player_id, idempotency_key, source, points, created_at, updated_at)
SELECT player_id, 'predict:' || player_id || ':' || match_id, 'predict', COALESCE(points, 0),
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM predictions
WHERE points IS NOT NULL AND player_id NOT IN (SELECT player_id FROM play_wallet);

INSERT OR IGNORE INTO play_ledger (player_id, idempotency_key, source, points, created_at, updated_at)
SELECT player_id, 'manager:' || player_id || ':' || match_id, 'manager', COALESCE(hits, 0),
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM manager_picks
WHERE hits IS NOT NULL AND player_id NOT IN (SELECT player_id FROM play_wallet);

INSERT OR IGNORE INTO play_ledger (player_id, idempotency_key, source, points, created_at, updated_at)
SELECT player_id, 'scorer:' || player_id || ':' || match_id, 'scorer', COALESCE(points, 0),
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM scorer_picks
WHERE points IS NOT NULL AND player_id NOT IN (SELECT player_id FROM play_wallet);

INSERT OR IGNORE INTO play_ledger (player_id, idempotency_key, source, points, created_at, updated_at)
SELECT player_id, 'fantasy:' || player_id || ':' || match_id, 'fantasy', COALESCE(points, 0),
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM fantasy_locks
WHERE points IS NOT NULL AND player_id NOT IN (SELECT player_id FROM play_wallet);

INSERT OR IGNORE INTO play_ledger (player_id, idempotency_key, source, points, created_at, updated_at)
SELECT player_id, 'bingo:' || player_id || ':' || match_id, 'bingo', COALESCE(points, 0),
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM bingo_picks
WHERE points IS NOT NULL AND player_id NOT IN (SELECT player_id FROM play_wallet);

INSERT OR IGNORE INTO play_ledger (player_id, idempotency_key, source, points, created_at, updated_at)
SELECT player_id, 'history:' || player_id || ':' || round_id, 'history', COALESCE(score, 0),
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM history_quiz_results
WHERE player_id NOT IN (SELECT player_id FROM play_wallet);

INSERT OR IGNORE INTO play_ledger (player_id, idempotency_key, source, points, created_at, updated_at)
SELECT player_id, 'checkin:' || player_id || ':' || match_id, 'checkin', 2,
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM checkin_stamps
WHERE player_id NOT IN (SELECT player_id FROM play_wallet);

INSERT INTO play_wallet (player_id, points, updated_at)
SELECT p.player_id, COALESCE(SUM(l.points), 0), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM play_players p
LEFT JOIN play_ledger l ON l.player_id = p.player_id
WHERE p.player_id NOT IN (SELECT player_id FROM play_wallet)
GROUP BY p.player_id;

INSERT OR IGNORE INTO play_player_badges (player_id, badge_id, awarded_at)
SELECT p.player_id, 'first-game', strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM play_players p
WHERE EXISTS (SELECT 1 FROM puzzle_results r WHERE r.player_id = p.player_id)
   OR EXISTS (SELECT 1 FROM predictions r WHERE r.player_id = p.player_id)
   OR EXISTS (SELECT 1 FROM manager_picks r WHERE r.player_id = p.player_id)
   OR EXISTS (SELECT 1 FROM scorer_picks r WHERE r.player_id = p.player_id)
   OR EXISTS (SELECT 1 FROM fantasy_squads r WHERE r.player_id = p.player_id)
   OR EXISTS (SELECT 1 FROM bingo_picks r WHERE r.player_id = p.player_id)
   OR EXISTS (SELECT 1 FROM history_quiz_results r WHERE r.player_id = p.player_id)
   OR EXISTS (SELECT 1 FROM checkin_stamps r WHERE r.player_id = p.player_id);

INSERT OR IGNORE INTO play_player_badges (player_id, badge_id, awarded_at)
SELECT p.player_id, 'all-six', strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM play_players p
WHERE EXISTS (SELECT 1 FROM puzzle_results r WHERE r.player_id = p.player_id)
  AND EXISTS (SELECT 1 FROM predictions r WHERE r.player_id = p.player_id)
  AND EXISTS (SELECT 1 FROM manager_picks r WHERE r.player_id = p.player_id)
  AND EXISTS (SELECT 1 FROM scorer_picks r WHERE r.player_id = p.player_id)
  AND EXISTS (SELECT 1 FROM fantasy_squads r WHERE r.player_id = p.player_id)
  AND EXISTS (SELECT 1 FROM bingo_picks r WHERE r.player_id = p.player_id);

INSERT OR IGNORE INTO play_player_badges (player_id, badge_id, awarded_at)
SELECT DISTINCT player_id, 'history-first', strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM history_quiz_results;

INSERT OR IGNORE INTO play_player_badges (player_id, badge_id, awarded_at)
SELECT player_id, 'streak-7', strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM puzzle_results
GROUP BY player_id
HAVING MAX(streak) >= 7;

INSERT OR IGNORE INTO play_player_badges (player_id, badge_id, awarded_at)
SELECT player_id, 'streak-30', strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM puzzle_results
GROUP BY player_id
HAVING MAX(streak) >= 30;

INSERT OR IGNORE INTO play_player_badges (player_id, badge_id, awarded_at)
SELECT player_id, 'share-card', strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM play_player_shares;

INSERT OR IGNORE INTO play_player_badges (player_id, badge_id, awarded_at)
SELECT DISTINCT player_id, 'first-stamp', strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM checkin_stamps;
