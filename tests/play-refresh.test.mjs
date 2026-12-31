
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { playApi } from '../play-api.js';
import { playStats } from '../play-stats.js';
import { playRefreshStatus } from '../play-extra.js';

const root = new URL('../', import.meta.url);

function setup(mode, count = 1, knownIds = true) {
  const db = new DatabaseSync(':memory:');
  for (const f of fs.readdirSync(new URL('migrations/', root)).filter(f => f.endsWith('.sql')).sort()) {
    db.exec(fs.readFileSync(new URL('migrations/' + f, root), 'utf8'));
  }
  const prepare = sql => {
    let args = [];
    return {
      bind(...a) { args = a; return this; },
      async first() { return db.prepare(sql).get(...args) || null; },
      async all() { return { results: db.prepare(sql).all(...args) }; },
      async run() { const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
    };
  };
  const data = {
    team: 5355, season: 2026,
    fixtures: Array.from({ length: count }, (_, i) => ({
      ...(knownIds ? { id: 100 + i } : {}),
      date: new Date(Date.now() - 86400000).toISOString().slice(0, 10),
      status: 'FT', gh: 0, ga: 0,
      home: { id: 5355, name: 'Warrenpoint Town' },
      away: { id: 200 + i, name: 'Opponent ' + (i + 1) },
    })),
  };
  const state = { mode, calls: 0 };
  const env = {
    STATS_KEY: 'test-key', API_FOOTBALL_KEY: 'test-api',
    FANS: { prepare, async batch(items) { return Promise.all(items.map(i => i.run())); } },
    ASSETS: { async fetch(req) {
      const p = new URL(req.url).pathname;
      return Response.json(p === '/data/football.json' ? data : { matches: [] });
    } },
  };
  const helpers = {
    football: async () => data,
    readJson: async (_e, _u, p) => p === '/content/squad.json' ? { players: [] } : { matches: [] },
    askFootballApi: async (_e, p) => {
      state.calls++;
      if (state.mode === 'limit' || (state.mode === 'partial' && state.calls > 1)) {
        throw new Error('API-Football: {"rateLimit":"Too many requests."}');
      }
      if (state.mode === 'error') throw new Error('API-Football 500');
      if (state.mode === 'empty') return [];
      if (p.startsWith('/fixtures?')) return [];
      if (p.includes('/lineups')) return [{ team: { id: 5355 }, startXI: [{ player: { name: 'Keeper' } }] }];
      return [{ type: 'Card', detail: 'Yellow Card', team: { id: 5355 }, player: { name: 'Keeper' } }];
    },
  };
  async function refresh() {
    const url = new URL('https://dev.warrenpointtownfc.pages.dev/api/play/refresh');
    const r = await playApi(new Request(url, { method: 'POST', headers: { 'X-Stats-Key': 'test-key' } }), env, url, helpers);
    return { status: r.status, retry: r.headers.get('Retry-After'), body: await r.json() };
  }
  async function stats() {
    const url = new URL('https://dev.warrenpointtownfc.pages.dev/play/stats');
    const r = await playStats(new Request(url, { headers: { 'X-Stats-Key': 'test-key' } }), env, url);
    assert.equal(r.status, 200);
    return r.text();
  }
  return { db, env, state, refresh, stats };
}

test('rate limit is reported by refresh and stats, including backoff and skipped retries', async () => {
  const t = setup('limit', 2);
  const a = await t.refresh();
  assert.equal(a.status, 429);
  assert.equal(a.body.ok, false);
  assert.equal(a.body.snapshotsRebuilt, true);
  assert.equal(a.body.rateLimited, true);
  assert.ok(a.body.retryAdvice);
  assert.ok(Date.parse(a.body.retryAfter) >= Date.parse(a.body.backoffUntil));
  assert.ok(Number(a.retry) > 0);
  assert.equal(a.body.requestsUsed, 1);
  assert.ok(a.body.retryAfter);
  assert.ok(Number(a.retry) > 0);
  assert.deepEqual(a.body.fixtures.map(f => f.status), ['rate_limited', 'rate_limited']);
  assert.match(await t.stats(), /<strong>Rate limited<\/strong>/);
  const b = await t.refresh();
  assert.equal(b.status, 429);
  assert.equal(b.body.ok, false);
  assert.equal(b.body.requestsUsed, 0);
  assert.equal(b.body.fixtures[0].status, 'skipped');
  assert.equal(b.body.fixtures[0].previousStatus, 'rate_limited');
  assert.equal(t.state.calls, 1);

  // Legacy records stored only the error message in gaps.
  for (const row of t.db.prepare('SELECT match_id, facts_json FROM play_match_facts').all()) {
    const f = JSON.parse(row.facts_json);
    delete f.apiResult;
    t.db.prepare('UPDATE play_match_facts SET facts_json = ? WHERE match_id = ?').run(JSON.stringify(f), row.match_id);
  }
  assert.ok((await playRefreshStatus(t.env)).fixtures.every(f => f.status === 'rate_limited'));

  for (const row of t.db.prepare('SELECT match_id, facts_json FROM play_match_facts').all()) {
    const f = JSON.parse(row.facts_json);
    f.apiCheckedAt = new Date(Date.now() - 7 * 3600000).toISOString();
    t.db.prepare('UPDATE play_match_facts SET facts_json = ? WHERE match_id = ?').run(JSON.stringify(f), row.match_id);
  }
  t.state.mode = 'success';
  const c = await t.refresh();
  assert.equal(c.status, 429);
  assert.equal(c.body.requestsUsed, 0);
  assert.equal(t.state.calls, 1);

  t.db.exec('UPDATE play_api_budget SET backoff_until = NULL');
  t.db.exec("UPDATE play_match_facts SET facts_json = json_set(facts_json, '$.apiCheckedAt', '2020-01-01T00:00:00.000Z')"); const d = await t.refresh();
  assert.equal(d.status, 200);
  assert.equal(d.body.ok, true);
  assert.equal(d.body.rateLimited, false);
  assert.match(await t.stats(), /<strong>Updated<\/strong>/);
  assert.doesNotMatch(await t.stats(), /<strong>Rate limited<\/strong>/);
  t.db.close();
});

for (const [mode, known, expectedCode, expected] of [
  ['success', true, 200, 'updated'],
  ['empty', true, 200, 'empty'],
  ['error', true, 503, 'error'],
  ['partial', true, 429, 'rate_limited'],
  ['limit', false, 429, 'rate_limited'],
  ['success', false, 503, 'unavailable'],
]) {
  test('refresh outcome: ' + mode + (known ? '' : ' without fixture id'), async () => {
    const t = setup(mode, 1, known);
    const r = await t.refresh();
    assert.equal(r.status, expectedCode);
    assert.equal(r.body.ok, expectedCode === 200);
    assert.equal(r.body.snapshotsRebuilt, true);
    assert.equal(r.body.fixtures[0].status, expected);
    assert.equal((await playRefreshStatus(t.env)).fixtures[0].status, expected);
    await t.stats();
    t.db.close();
  });
}

test('daily budget exhaustion is not reported as success', async () => {
  const t = setup('success');
  const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/London' }).format(new Date());
  t.db.prepare('INSERT INTO play_api_budget (day, used) VALUES (?, 20)').run(day);
  const r = await t.refresh();
  assert.equal(r.status, 503);
  assert.equal(r.body.ok, false);
  assert.equal(r.body.fixtures[0].status, 'budget_exhausted');
  assert.equal(t.state.calls, 0);
  assert.match(await t.stats(), /Daily budget used up/);
  t.db.close();
});
