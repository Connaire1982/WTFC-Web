import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, addPlayer } from './d1-helper.mjs';
import { issueEligibleRewards } from '../play-rewards.js';
import { prizeEligible, prizesEnabled } from '../play-prizes.js';

test('a 7-day puzzle streak issues one held shop code', async () => {
  const { db, FANS } = makeDb();
  const id = addPlayer(db);
  db.prepare('INSERT INTO puzzle_results (player_id, puzzle_date, solved, attempts, streak, created_at) VALUES (?, ?, 1, 1, 7, ?)').run(id, '2026-12-31', '2026-12-31T12:00:00.000Z');
  const play = {
    streakRewards: [{ id: 'puzzle-streak-7', game: 'puzzle', days: 7, label: '7-day puzzle streak', percentOff: 10 }],
    shopDiscountPool: [{ code: 'POINT7A', label: '10% off club shop', percentOff: 10 }],
  };
  const first = await issueEligibleRewards({ FANS }, id, play);
  const second = await issueEligibleRewards({ FANS }, id, play);
  assert.equal(first[0].ok, true);
  assert.equal(first[0].code, 'POINT7A');
  assert.equal(second[0].already, true);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM streak_rewards').get().n, 1);
});

test('predictor streaks never issue a discount', async () => {
  const { db, FANS } = makeDb();
  const id = addPlayer(db);
  const play = {
    streakRewards: [{ id: 'predict-streak-7', game: 'predictor', days: 7, label: 'Nope', percentOff: 10 }],
    shopDiscountPool: [{ code: 'POINT7A', label: '10% off club shop', percentOff: 10 }],
  };
  const issued = await issueEligibleRewards({ FANS }, id, play);
  assert.equal(issued.length, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM streak_rewards').get().n, 0);
});

test('prize allow-list blocks forecast and chance games', () => {
  assert.equal(prizeEligible('puzzle'), true);
  assert.equal(prizeEligible('history'), true);
  assert.equal(prizeEligible('predictor'), false);
  assert.equal(prizeEligible('predict'), false);
  assert.equal(prizeEligible('scorer'), false);
  assert.equal(prizeEligible('fantasy'), false);
  assert.equal(prizeEligible('bingo'), false);
  assert.equal(prizesEnabled({}), false);
});
