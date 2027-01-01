import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, addPlayer } from './d1-helper.mjs';
import { buildTables, loadTables, readTableSnapshot } from '../play-tables.js';
import { playApi, rescorePlay } from '../play-api.js';

const play = {
  puzzleSolvePoints: 1, puzzleGuessPenalty: 0, puzzleMinSolvePoints: 1, puzzleStreakEvery: 7, puzzleStreakBonus: 1,
  predictorExactPoints: 5, predictorResultPoints: 3, managerPointsPerHit: 1,
  seasonStart: '2026-07-01', seasonEnd: '2027-06-30',
};
const football = {
  team: 5355, season: 2026,
  fixtures: [{
    date: '2026-12-26', time: '15:00', status: 'FT', gh: 2, ga: 1,
    home: { id: 5355, name: 'Warrenpoint Town' },
    away: { id: 2, name: 'Newry City' },
  }],
};

function helpers() {
  return {
    football: async () => football,
    readJson: async (_e, _u, path) => {
      if (path === '/content/play.json') return play;
      if (path === '/content/squad.json') return { players: [{ name: 'Devine' }] };
      if (path === '/content/matches.json') return { matches: [{ date: '2026-12-26', opponent: 'Newry City', lineup: ['Devine'] }] };
      return { matches: [] };
    },
    play,
    fixturesCms: { matches: [] },
  };
}

function seed(db) {
  const a = addPlayer(db, '11111111-1111-4111-8111-111111111111');
  const b = addPlayer(db, '22222222-2222-4222-8222-222222222222');
  db.prepare('UPDATE play_players SET nickname = ? WHERE player_id = ?').run('Test Fan 2', b);
  db.prepare('INSERT INTO puzzle_results (player_id, puzzle_date, solved, attempts, streak, created_at) VALUES (?, ?, 1, 1, 1, ?)').run(a, '2026-12-26', '2026-12-26T12:00:00.000Z');
  db.prepare('INSERT INTO predictions (player_id, match_id, home_goals, away_goals, points, created_at, updated_at) VALUES (?, ?, 2, 1, NULL, ?, ?)').run(a, '2026-12-26-newry-city', '2026-12-26T12:00:00.000Z', '2026-12-26T12:00:00.000Z');
  db.prepare('INSERT INTO predictions (player_id, match_id, home_goals, away_goals, points, created_at, updated_at) VALUES (?, ?, 1, 0, NULL, ?, ?)').run(b, '2026-12-26-newry-city', '2026-12-26T12:00:00.000Z', '2026-12-26T12:00:00.000Z');
  db.prepare('INSERT INTO manager_picks (player_id, match_id, formation, picks_json, hits, created_at, updated_at) VALUES (?, ?, ?, ?, NULL, ?, ?)').run(a, '2026-12-26-newry-city', '4-4-2', JSON.stringify(['Devine']), '2026-12-26T12:00:00.000Z', '2026-12-26T12:00:00.000Z');
  return { a, b };
}

function publicGames(built) {
  const strip = rows => (rows || []).map(r => ({ player_id: r.player_id, nickname: r.nickname, points: r.points, played: r.played, puzzle: r.puzzle, predictor: r.predictor, manager: r.manager, scorer: r.scorer, fantasy: r.fantasy, bingo: r.bingo }));
  return {
    puzzle: strip(built.games.puzzle),
    predictor: strip(built.games.predictor),
    manager: strip(built.games.manager),
    shield: strip(built.games.shield),
  };
}

test('precomputed tables match the on-the-fly calculation for seed data', async () => {
  const { db, FANS } = makeDb();
  seed(db);
  const env = { FANS };
  await rescorePlay(env, new URL('https://preview.example/'), football, helpers());
  const live = await buildTables(env, football, play, 'month', '2026-12', []);
  const snap = await readTableSnapshot(env, 'month', '2026-12');
  assert.ok(snap);
  assert.deepEqual(publicGames(snap), publicGames(live));
  const loaded = await loadTables(env, football, play, 'month', '2026-12', []);
  assert.deepEqual(publicGames(loaded), publicGames(live));
});

test('a missing month snapshot does not rebuild tables on the request', async () => {
  const { db, FANS } = makeDb();
  seed(db);
  const env = { FANS };
  const h = helpers();
  const month = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit' }).format(new Date());
  assert.equal(await readTableSnapshot(env, 'month', month), null);
  const tablesUrl = new URL('https://preview.example/api/play/tables');
  const hubUrl = new URL('https://preview.example/api/play/hub');
  const tablesStart = Date.now();
  const tables = await playApi(new Request(tablesUrl), env, tablesUrl, h);
  const tablesMs = Date.now() - tablesStart;
  const hubStart = Date.now();
  const hub = await playApi(new Request(hubUrl), env, hubUrl, h);
  const hubMs = Date.now() - hubStart;
  const tablesBody = await tables.json();
  const hubBody = await hub.json();
  assert.equal(tables.status, 200);
  assert.equal(hub.status, 200);
  assert.equal(tablesBody.ok, true);
  assert.equal(hubBody.ok, true);
  assert.equal(await readTableSnapshot(env, 'month', month), null);
  assert.ok(tablesMs < 300, `tables took ${tablesMs}ms`);
  assert.ok(hubMs < 300, `hub took ${hubMs}ms`);
  assert.ok(tablesBody.serverMs < 300, `tables serverMs ${tablesBody.serverMs}`);
  assert.ok(hubBody.serverMs < 300, `hub serverMs ${hubBody.serverMs}`);
});

test('hub and tables reads stay under 300ms on local seed data', async () => {
  const { db, FANS } = makeDb();
  seed(db);
  const env = { FANS };
  const h = helpers();
  await rescorePlay(env, new URL('https://preview.example/'), football, h);
  const hubUrl = new URL('https://preview.example/api/play/hub');
  const tablesUrl = new URL('https://preview.example/api/play/tables');
  const hubStart = Date.now();
  const hub = await playApi(new Request(hubUrl, { headers: { 'X-Play-Id': '11111111-1111-4111-8111-111111111111' } }), env, hubUrl, h);
  const hubMs = Date.now() - hubStart;
  const tablesStart = Date.now();
  const tables = await playApi(new Request(tablesUrl), env, tablesUrl, h);
  const tablesMs = Date.now() - tablesStart;
  assert.equal(hub.status, 200);
  assert.equal(tables.status, 200);
  const hubBody = await hub.json();
  const tablesBody = await tables.json();
  assert.equal(hubBody.ok, true);
  assert.equal(tablesBody.ok, true);
  assert.ok(Array.isArray(hubBody.podium));
  assert.ok(hubMs < 300, `hub took ${hubMs}ms`);
  assert.ok(hubBody.serverMs < 300, `hub serverMs ${hubBody.serverMs}`);
  assert.ok(tablesMs < 300, `tables took ${tablesMs}ms`);
  console.log(JSON.stringify({ playTimingTest: true, hubMs, tablesMs, hubServerMs: hubBody.serverMs, tablesServerMs: tablesBody.serverMs }));
});
