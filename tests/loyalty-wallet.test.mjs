import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, addPlayer } from './d1-helper.mjs';
import { backfillMissingBadges, backfillMissingWallets, creditWallet, syncWallet, walletSummary, walletView } from '../play-loyalty.js';
import { playApi } from '../play-api.js';

test('wallet recalculation never double-awards the same puzzle result', async () => {
  const { db, FANS } = makeDb();
  const id = addPlayer(db);
  db.prepare('INSERT INTO puzzle_results (player_id, puzzle_date, solved, attempts, streak, created_at) VALUES (?, ?, 1, 1, 1, ?)').run(id, '2026-12-30', '2026-12-30T12:00:00.000Z');
  const play = { puzzleSolvePoints: 1, puzzleGuessPenalty: 0, puzzleMinSolvePoints: 1, puzzleStreakEvery: 7, puzzleStreakBonus: 1 };
  const first = await syncWallet({ FANS }, id, play);
  const second = await syncWallet({ FANS }, id, play);
  assert.equal(first.points, 1);
  assert.equal(second.points, 1);
  const rows = db.prepare('SELECT COUNT(*) AS n FROM play_ledger WHERE player_id = ?').get(id);
  assert.equal(rows.n, 1);
  const wallet = db.prepare('SELECT points FROM play_wallet WHERE player_id = ?').get(id);
  assert.equal(wallet.points, 1);
});

test('wallet updates the same ledger key when a prediction is later scored', async () => {
  const { db, FANS } = makeDb();
  const id = addPlayer(db);
  db.prepare('INSERT INTO predictions (player_id, match_id, home_goals, away_goals, points, created_at, updated_at) VALUES (?, ?, 1, 0, 5, ?, ?)').run(id, '2026-12-26-newry-city', '2026-12-26T12:00:00.000Z', '2026-12-26T12:00:00.000Z');
  await syncWallet({ FANS }, id, {});
  db.prepare('UPDATE predictions SET points = 3 WHERE player_id = ?').run(id);
  const again = await syncWallet({ FANS }, id, {});
  assert.equal(again.points, 3);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM play_ledger WHERE player_id = ?').get(id).n, 1);
});

test('wallet view reads the stored total instead of rewriting the ledger', async () => {
  const { db, FANS } = makeDb();
  const id = addPlayer(db);
  db.prepare('INSERT INTO puzzle_results (player_id, puzzle_date, solved, attempts, streak, created_at) VALUES (?, ?, 1, 1, 1, ?)').run(id, '2026-12-30', '2026-12-30T12:00:00.000Z');
  await creditWallet({ FANS }, id, { puzzleSolvePoints: 1, puzzleMinSolvePoints: 1, puzzleStreakEvery: 7, puzzleStreakBonus: 1 }, { source: 'puzzle', roundId: '2026-12-30' });
  const before = db.prepare('SELECT updated_at FROM play_ledger WHERE player_id = ?').get(id).updated_at;
  const view = await walletView({ FANS }, id, {});
  assert.equal(view.points, 1);
  assert.equal(db.prepare('SELECT updated_at FROM play_ledger WHERE player_id = ?').get(id).updated_at, before);
});

test('hub backfills a missing wallet from earlier game results', async () => {
  const { db, FANS } = makeDb();
  const id = addPlayer(db);
  db.prepare('INSERT INTO puzzle_results (player_id, puzzle_date, solved, attempts, streak, created_at) VALUES (?, ?, 1, 1, 1, ?)').run(id, '2026-12-30', '2026-12-30T12:00:00.000Z');
  db.prepare('INSERT INTO predictions (player_id, match_id, home_goals, away_goals, points, created_at, updated_at) VALUES (?, ?, 2, 1, 5, ?, ?)').run(id, '2026-12-26-newry-city', '2026-12-26T12:00:00.000Z', '2026-12-26T12:00:00.000Z');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM play_wallet WHERE player_id = ?').get(id).n, 0);
  const play = { puzzleSolvePoints: 1, puzzleGuessPenalty: 0, puzzleMinSolvePoints: 1, puzzleStreakEvery: 7, puzzleStreakBonus: 1 };
  const summary = await walletSummary({ FANS }, id, play);
  assert.equal(summary.points, 6);
  assert.equal(db.prepare('SELECT points FROM play_wallet WHERE player_id = ?').get(id).points, 6);

  db.prepare('DELETE FROM play_wallet WHERE player_id = ?').run(id);
  const url = new URL('https://preview.example/api/play/hub');
  const hub = await playApi(new Request(url, { headers: { 'X-Play-Id': id } }), { FANS }, url, {
    football: async () => ({ team: 5355, season: 2026, fixtures: [] }),
    readJson: async (_e, _u, path) => path === '/content/play.json' ? play : { matches: [], fixtures: [] },
  });
  const body = await hub.json();
  assert.equal(body.ok, true);
  assert.equal(body.wallet.points, 6);
  assert.equal(db.prepare('SELECT points FROM play_wallet WHERE player_id = ?').get(id).points, 6);
});

test('one-off wallet backfill creates missing wallets for every player', async () => {
  const { db, FANS } = makeDb();
  const a = addPlayer(db, '11111111-1111-4111-8111-111111111111');
  const b = addPlayer(db, '22222222-2222-4222-8222-222222222222');
  db.prepare('INSERT INTO puzzle_results (player_id, puzzle_date, solved, attempts, streak, created_at) VALUES (?, ?, 1, 1, 1, ?)').run(a, '2026-12-30', '2026-12-30T12:00:00.000Z');
  db.prepare('INSERT INTO predictions (player_id, match_id, home_goals, away_goals, points, created_at, updated_at) VALUES (?, ?, 2, 1, 5, ?, ?)').run(b, '2026-12-26-newry-city', '2026-12-26T12:00:00.000Z', '2026-12-26T12:00:00.000Z');
  const play = { puzzleSolvePoints: 1, puzzleGuessPenalty: 0, puzzleMinSolvePoints: 1, puzzleStreakEvery: 7, puzzleStreakBonus: 1 };
  const first = await backfillMissingWallets({ FANS }, play);
  const second = await backfillMissingWallets({ FANS }, play);
  assert.equal(first.created, 2);
  assert.equal(second.created, 0);
  assert.equal(db.prepare('SELECT points FROM play_wallet WHERE player_id = ?').get(a).points, 1);
  assert.equal(db.prepare('SELECT points FROM play_wallet WHERE player_id = ?').get(b).points, 5);
  assert.deepEqual(db.prepare('SELECT badge_id FROM play_player_badges WHERE player_id = ? ORDER BY badge_id').all(a).map(r => r.badge_id), ['first-game']);
  assert.deepEqual(db.prepare('SELECT badge_id FROM play_player_badges WHERE player_id = ? ORDER BY badge_id').all(b).map(r => r.badge_id), ['first-game']);
});

test('badge backfill awards every badge past play already qualifies for', async () => {
  const { db, FANS } = makeDb();
  const id = addPlayer(db, '33333333-3333-4333-8333-333333333333');
  const now = '2026-12-30T12:00:00.000Z';
  db.prepare('INSERT INTO puzzle_results (player_id, puzzle_date, solved, attempts, streak, created_at) VALUES (?, ?, 1, 1, 7, ?)').run(id, '2026-12-30', now);
  db.prepare('INSERT INTO predictions (player_id, match_id, home_goals, away_goals, points, created_at, updated_at) VALUES (?, ?, 1, 0, 3, ?, ?)').run(id, '2026-12-26-newry-city', now, now);
  db.prepare('INSERT INTO manager_picks (player_id, match_id, formation, picks_json, hits, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)').run(id, '2026-12-26-newry-city', '4-4-2', '[]', now, now);
  db.prepare('INSERT INTO scorer_picks (player_id, match_id, player_name, points, created_at, updated_at) VALUES (?, ?, ?, 2, ?, ?)').run(id, '2026-12-26-newry-city', 'Devine', now, now);
  db.prepare('INSERT INTO fantasy_squads (player_id, players_json, captain, updated_at) VALUES (?, ?, ?, ?)').run(id, '[]', 'Devine', now);
  db.prepare('INSERT INTO bingo_picks (player_id, match_id, events_json, points, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)').run(id, '2026-12-26-newry-city', '[]', now, now);
  db.prepare('INSERT INTO play_player_shares (player_id, first_shared_at) VALUES (?, ?)').run(id, now);
  db.prepare('INSERT INTO play_wallet (player_id, points, updated_at) VALUES (?, ?, ?)').run(id, 12, now);
  const play = { puzzleSolvePoints: 1, puzzleGuessPenalty: 0, puzzleMinSolvePoints: 1, puzzleStreakEvery: 7, puzzleStreakBonus: 1 };
  const first = await backfillMissingBadges({ FANS }, play);
  const second = await backfillMissingBadges({ FANS }, play);
  const badges = db.prepare('SELECT badge_id FROM play_player_badges WHERE player_id = ? ORDER BY badge_id').all(id).map(r => r.badge_id);
  assert.deepEqual(badges, ['all-six', 'first-game', 'share-card', 'streak-7']);
  assert.equal(first.awarded, 4);
  assert.equal(second.awarded, 0);

  const url = new URL('https://preview.example/api/play/hub');
  const hub = await playApi(new Request(url, { headers: { 'X-Play-Id': id } }), { FANS }, url, {
    football: async () => ({ team: 5355, season: 2026, fixtures: [] }),
    readJson: async (_e, _u, path) => path === '/content/play.json' ? play : { matches: [], fixtures: [] },
  });
  const body = await hub.json();
  assert.equal(body.wallet.points, 12);
  assert.deepEqual((body.wallet.badges || []).map(b => b.id).sort(), ['all-six', 'first-game', 'share-card', 'streak-7']);
});
