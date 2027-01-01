import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { makeDb, addPlayer } from './d1-helper.mjs';
import { confirmationsOn, directSignup } from '../play-mail.js';
import { autoRescore, playApi } from '../play-api.js';
import { historyReady } from '../play-history.js';
import { issueEligibleRewards, rewardsReady } from '../play-rewards.js';

const live = new URL('https://warrenpointtownfc.co.uk/');
const cms = JSON.parse(fs.readFileSync(new URL('../content/play.json', import.meta.url), 'utf8'));
const football = { team: 5355, season: 2026, fixtures: [{ date: '2026-12-31', time: '15:00', status: 'FT', gh: 0, ga: 2, league: 'Championship', home: { id: 1, name: 'Strabane Athletic' }, away: { id: 5355, name: 'Warrenpoint Town' } }] };
const helpers = play => ({ football: async () => football, readJson: async (_e, _u, p) => p === '/content/play.json' ? play : p === '/content/squad.json' ? { players: [] } : p === '/data/football.json' ? football : { matches: [] } });

test('confirmation links are used only when email can be sent', () => {
  assert.equal(confirmationsOn({}, live), false);
  assert.equal(confirmationsOn({ EMAIL_SENDING_ENABLED: '1' }, live), false);
  assert.equal(confirmationsOn({ EMAIL_SENDING_ENABLED: '1', EMAIL: {} }, live), true);
  assert.equal(confirmationsOn({}, new URL('https://dev.example/')), false);
  assert.equal(confirmationsOn({ EMAIL_SENDING_ENABLED: '1' }, new URL('https://dev.example/')), true);
});

test('without confirmation emails a sign-up joins the list straight away', async () => {
  const { db, FANS } = makeDb();
  const playerId = '11111111-1111-4111-8111-111111111111';
  assert.equal((await directSignup({ FANS }, { email: 'Fan@example.com', consent: false })).ok, false);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM signups').get().n, 0);
  assert.equal((await directSignup({ FANS }, { email: 'Fan@example.com', consent: true, source: 'homepage', linkPlayer: true, playerId })).ok, true);
  assert.equal(db.prepare('SELECT source FROM signups WHERE email = ?').get('fan@example.com').source, 'homepage');
  assert.equal(db.prepare('SELECT player_id FROM signup_meta').get().player_id, playerId);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM email_outbox').get().n, 0);
});

test('the placeholder quiz and empty discount pool stay closed', async () => {
  assert.equal(historyReady(cms), false);
  assert.equal(rewardsReady(cms), false);
  const { db, FANS } = makeDb();
  const id = addPlayer(db);
  db.prepare('INSERT INTO puzzle_results (player_id, puzzle_date, solved, attempts, streak, created_at) VALUES (?, ?, 1, 1, 7, ?)').run(id, '2026-12-31', '2026-12-31T12:00:00.000Z');
  assert.deepEqual(await issueEligibleRewards({ FANS }, id, cms), []);
  for (const p of ['history', 'rewards']) {
    const url = new URL('https://preview.example/api/play/' + p);
    assert.equal((await playApi(new Request(url), { FANS }, url, helpers(cms))).status, 404);
  }
  const open = { ...cms, historyQuizQuestions: [{ id: 'q', question: 'Q?', options: ['A', 'B'], answer: 'A', verified: true }], shopDiscountPool: [{ code: 'REAL1' }] };
  for (const p of ['history', 'rewards']) {
    const url = new URL('https://preview.example/api/play/' + p);
    assert.equal((await playApi(new Request(url), { FANS }, url, helpers(open))).status, 200);
  }
});

test('a visit scores finished games in the background, once per window', async () => {
  const { db, FANS } = makeDb();
  const id = addPlayer(db);
  db.prepare('INSERT INTO predictions (player_id, match_id, home_goals, away_goals, points, created_at, updated_at) VALUES (?, ?, 2, 0, NULL, ?, ?)').run(id, '2026-12-31-strabane-athletic', '2026-12-30T12:00:00.000Z', '2026-12-30T12:00:00.000Z');
  assert.equal(await autoRescore({ FANS }, live, helpers(cms)), true);
  assert.equal(db.prepare('SELECT points FROM predictions').get().points, 5);
  assert.ok(db.prepare('SELECT COUNT(*) AS n FROM play_table_snapshots').get().n > 0);
  assert.equal(await autoRescore({ FANS }, live, helpers(cms)), false);
});
