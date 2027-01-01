import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, addPlayer } from './d1-helper.mjs';
import { ensureCheckinCode, inCheckinWindow, stampCheckin } from '../play-checkin.js';

const fixture = {
  date: '2026-12-31',
  time: '15:00',
  home: { id: 5355, name: 'Warrenpoint Town' },
  away: { id: 9, name: 'Newry City' },
};

test('check-in window covers the period around kick-off', () => {
  const cfg = { before: 90, after: 120 };
  assert.equal(inCheckinWindow(fixture, cfg, new Date('2026-12-31T13:00:00Z')), false);
  assert.equal(inCheckinWindow(fixture, cfg, new Date('2026-12-31T14:00:00Z')), true);
  assert.equal(inCheckinWindow(fixture, cfg, new Date('2026-12-31T16:30:00Z')), true);
  assert.equal(inCheckinWindow(fixture, cfg, new Date('2026-12-31T18:00:00Z')), false);
});

test('one stamp per player per match, and under-13 data is not stored', async () => {
  const { db, FANS } = makeDb();
  const id = addPlayer(db);
  const env = { FANS };
  const code = await ensureCheckinCode(env, '2026-12-31-newry-city', '1');
  const base = {
    playerId: id,
    matchId: '2026-12-31-newry-city',
    token: code.token,
    fixture,
    teamId: 5355,
    play: { checkinWindowBeforeMinutes: 90, checkinWindowAfterMinutes: 180 },
    friendly: false,
    now: new Date('2026-12-31T15:10:00Z'),
  };
  const under = await stampCheckin(env, { ...base, age13: false });
  assert.equal(under.stored, false);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM checkin_stamps').get().n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM play_players').get().n, 1);
  const first = await stampCheckin(env, { ...base, age13: true });
  const second = await stampCheckin(env, { ...base, age13: true });
  assert.equal(first.ok, true);
  assert.equal(first.points, 2);
  assert.equal(second.already, true);
  assert.equal(second.points, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM checkin_stamps').get().n, 1);
});

test('expired or out-of-window tokens cannot stamp', async () => {
  const { db, FANS } = makeDb();
  const id = addPlayer(db);
  const env = { FANS };
  const code = await ensureCheckinCode(env, '2026-12-31-newry-city', '1', { tokenMinutes: 20, now: new Date('2026-12-31T15:00:00Z') });
  db.prepare('UPDATE checkin_codes SET expires_at = ?').run('2026-12-31T14:00:00.000Z');
  const expired = await stampCheckin(env, {
    playerId: id, matchId: '2026-12-31-newry-city', token: code.token, age13: true, fixture, teamId: 5355,
    play: { checkinWindowBeforeMinutes: 90, checkinWindowAfterMinutes: 180 }, friendly: false, now: new Date('2026-12-31T15:10:00Z'),
  });
  assert.equal(expired.ok, false);
  const fresh = await ensureCheckinCode(env, '2026-12-31-newry-city', '1', { tokenMinutes: 20, now: new Date('2026-12-31T15:10:00Z'), refresh: true });
  const outside = await stampCheckin(env, {
    playerId: id, matchId: '2026-12-31-newry-city', token: fresh.token, age13: true, fixture, teamId: 5355,
    play: { checkinWindowBeforeMinutes: 90, checkinWindowAfterMinutes: 120 }, friendly: false, now: new Date('2026-12-31T18:30:00Z'),
  });
  assert.equal(outside.ok, false);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM checkin_stamps').get().n, 0);
});

test('rotated codes stop working', async () => {
  const { db, FANS } = makeDb();
  const id = addPlayer(db);
  const env = { FANS };
  const first = await ensureCheckinCode(env, '2026-12-31-newry-city', '1');
  await ensureCheckinCode(env, '2026-12-31-newry-city', '2');
  const result = await stampCheckin(env, {
    playerId: id,
    matchId: '2026-12-31-newry-city',
    token: first.token,
    age13: true,
    fixture,
    teamId: 5355,
    play: {},
    friendly: false,
    now: new Date('2026-12-31T15:10:00Z'),
  });
  assert.equal(result.ok, false);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM checkin_stamps').get().n, 0);
});
