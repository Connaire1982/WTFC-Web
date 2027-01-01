-- One-off loyalty wallet backfill for players who earned points before wallets existed.
-- Idempotent: existing wallet and ledger rows are left unchanged.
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
