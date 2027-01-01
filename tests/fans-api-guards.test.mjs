import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { makeDb } from './d1-helper.mjs';
import { playApi } from '../play-api.js';

function helpers() {
  const football = {
    team: 5355,
    fixtures: [{
      date: '2027-01-09', time: '15:00', status: 'NS',
      home: { id: 5355, name: 'Warrenpoint Town' },
      away: { id: 1, name: 'Oxford Sunnyside' },
    }],
  };
  return {
    football: async () => football,
    readJson: async (_e, _u, p) => {
      if (p === '/content/squad.json') return { players: [] };
      if (p === '/content/play.json') return JSON.parse(fs.readFileSync(new URL('../content/play.json', import.meta.url), 'utf8'));
      return { matches: [] };
    },
  };
}

test('poster API is hidden without staff auth', async () => {
  const { FANS } = makeDb();
  const env = { FANS, STATS_KEY: 'staff-key' };
  const url = new URL('https://preview.example/api/play/poster?match=2027-01-09-oxford-sunnyside');
  const denied = await playApi(new Request(url), env, url, helpers());
  assert.equal(denied.status, 401);
  const allowed = await playApi(new Request(url, { headers: { 'X-Stats-Key': 'staff-key' } }), env, url, helpers());
  assert.equal(allowed.status, 200);
  const body = await allowed.json();
  assert.equal(body.ok, true);
  assert.ok(body.url.includes('/play/checkin'));
});

test('under-13 check-in writes no player, stamp or rate-limit row', async () => {
  const { db, FANS } = makeDb();
  const env = { FANS };
  const url = new URL('https://preview.example/api/play/checkin');
  const res = await playApi(new Request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://preview.example' },
    body: JSON.stringify({ match: '2027-01-09-oxford-sunnyside', code: 'nope', age13: false }),
  }), env, url, helpers());
  assert.equal(res.status, 403);
  const body = await res.json();
  assert.equal(body.stored, false);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM play_players').get().n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM checkin_stamps').get().n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM play_rate').get().n, 0);
});
