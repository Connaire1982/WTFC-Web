import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, addPlayer } from './d1-helper.mjs';
import { creditWallet, syncWallet, walletView } from '../play-loyalty.js';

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
