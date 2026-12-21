// Cloudflare Pages advanced-mode worker.
// Serves the static site, plus /api/football: Warrenpoint Town fixtures, results,
// league table and crests from API-Football (api-sports.io), cached for 15 minutes.
// Needs the secret API_FOOTBALL_KEY on the Pages project. Optional vars:
// SEASON (default: current season start year), TEAM_ID (default: looked up by name).

const API = 'https://v3.football.api-sports.io';
const CACHE_SECONDS = 900;

function seasonNow() {
  const d = new Date();
  return d.getUTCMonth() >= 6 ? d.getUTCFullYear() : d.getUTCFullYear() - 1;
}

async function api(env, path) {
  const r = await fetch(API + path, { headers: { 'x-apisports-key': env.API_FOOTBALL_KEY } });
  if (!r.ok) throw new Error('API-Football ' + r.status);
  const j = await r.json();
  if (j.errors && Object.keys(j.errors).length) throw new Error(JSON.stringify(j.errors));
  return j.response;
}

async function build(env) {
  const season = Number(env.SEASON) || seasonNow();
  let team = Number(env.TEAM_ID);
  if (!team) {
    const t = await api(env, '/teams?search=Warrenpoint');
    const hit = t.find(x => x.team.country === 'Northern-Ireland') || t[0];
    if (!hit) throw new Error('Warrenpoint Town not found');
    team = hit.team.id;
  }
  const fx = await api(env, `/fixtures?team=${team}&season=${season}`);
  const fixtures = fx.map(f => {
    const iso = new Date(f.fixture.date);
    const local = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(iso);
    const p = Object.fromEntries(local.map(x => [x.type, x.value]));
    return {
      date: `${p.year}-${p.month}-${p.day}`,
      time: `${p.hour}:${p.minute}`,
      status: f.fixture.status.short,
      venue: f.fixture.venue && f.fixture.venue.name,
      league: f.league.name,
      leagueId: f.league.id,
      home: { id: f.teams.home.id, name: f.teams.home.name, logo: f.teams.home.logo },
      away: { id: f.teams.away.id, name: f.teams.away.name, logo: f.teams.away.logo },
      gh: f.goals.home,
      ga: f.goals.away,
    };
  });
  // League table for the main league competition (the one with the most fixtures).
  let table = [], tableName = '';
  const counts = {};
  fixtures.forEach(f => (counts[f.leagueId] = (counts[f.leagueId] || 0) + 1));
  const leagueId = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
  if (leagueId) {
    try {
      const st = await api(env, `/standings?league=${leagueId}&season=${season}`);
      const lg = st[0] && st[0].league;
      if (lg) {
        tableName = lg.name;
        const group = lg.standings.find(g => g.some(r => r.team.id === team)) || lg.standings[0] || [];
        table = group.map(r => ({ rank: r.rank, id: r.team.id, name: r.team.name, logo: r.team.logo, p: r.all.played, w: r.all.win, d: r.all.draw, l: r.all.lose, gd: r.goalsDiff, pts: r.points }));
      }
    } catch (e) { /* table is optional */ }
  }
  return { team, season, fixtures, table, tableName, updated: new Date().toISOString() };
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname !== '/api/football') return env.ASSETS.fetch(request);
    if (!env.API_FOOTBALL_KEY) return Response.json({ error: 'not configured' }, { status: 503 });
    const cache = caches.default;
    const key = new Request(url.origin + '/api/football');
    let res = await cache.match(key);
    if (res) return res;
    try {
      const body = await build(env);
      res = Response.json(body, { headers: { 'Cache-Control': `public, max-age=${CACHE_SECONDS}` } });
      ctx.waitUntil(cache.put(key, res.clone()));
      return res;
    } catch (e) {
      return Response.json({ error: String(e.message || e) }, { status: 502 });
    }
  },
};
