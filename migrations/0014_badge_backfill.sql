-- Award badges that existing players already qualify for from past play.
-- Idempotent: INSERT OR IGNORE leaves badges already awarded unchanged.
-- Apply after 0013 if that file was applied before badge backfill was added:
--   wrangler d1 execute <DEV_DB_NAME> --local --file=migrations/0014_badge_backfill.sql
--   wrangler d1 execute <DEV_DB_NAME> --remote --file=migrations/0014_badge_backfill.sql
-- POST /api/play/refresh and the scheduled job also award these badges with the live rules.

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
