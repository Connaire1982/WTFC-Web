// Cloudflare Pages advanced-mode worker.
// Serves the static site, plus files that change without a redeploy, read live from the
// GitHub repo (cached for 5 minutes) with the deployed copy as a fallback:
//   /content/*    -> content/*
//   /img/*        -> img/*
//   /docs/*       -> docs/*
// /api/football is data/football.json too, except after a game: until that file has the result,
// API-Football is asked directly (see football()).
// Preview and local hosts serve the deployed copy first so a dev branch can be checked
// before anything is merged to main. Production keeps reading CMS files from main.
//
// POST /api/contact, POST /api/signup, GET /api/calendar.ics, GET/POST /api/polls,
// and /api/play/* for the Play It games hub.

import { autoRescore, playApi, rebuildPlaySnapshots, rescorePlay } from './play-api.js';
import { backfillMissingWallets } from './play-loyalty.js';
import { playStats, recordPageView } from './play-stats.js';
import { refreshPlayMatchData } from './play-extra.js';
import { confirmationsOn, confirmSignup, createCrmSync, createEmailSender, directSignup, requestSignup, unsubscribeSignup } from './play-mail.js';
import { prizesEnabled } from './play-prizes.js';
import { qrSvg } from './play-qr.js';
import { statsKeyOk } from './play-stats.js';

const TOPICS = ['Tickets and matchdays', 'Playing for the club', 'Volunteering', 'Sponsorship', 'Clubhouse hire', 'Shop', 'Membership / season ticket', 'Youth football', 'Ladies football', 'Walking football', 'Milltown redevelopment', 'Something else'];

const REPO = 'https://raw.githubusercontent.com/Connaire1982/WTFC-Web/main';
const CACHE_SECONDS = 300;
const TYPES = { json: 'application/json', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', pdf: 'application/pdf', svg: 'image/svg+xml', ico: 'image/x-icon', txt: 'text/plain', xml: 'application/xml', ics: 'text/calendar' };
const PROD_HOSTS = new Set(['warrenpointtownfc.co.uk', 'www.warrenpointtownfc.co.uk', 'warrenpointtownfc.pages.dev']);
const PAGES = ['/', '/play', '/play/tables', '/play/puzzle', '/play/predict', '/play/manager', '/play/passport', '/play/checkin', '/ratings', '/privacy', '/sponsorship', '/shop', '/youth', '/ladies', '/milltown', '/clubhouse', '/membership', '/partners'];

const pollMemory = globalThis.__wtfcPolls || (globalThis.__wtfcPolls = new Map());

function repoPath(pathname) {
  if (pathname.startsWith('/content/') || pathname.startsWith('/img/') || pathname.startsWith('/docs/')) return pathname;
  return null;
}

const reply = (status, ok, extra) => new Response(JSON.stringify({ ok, ...(extra || {}) }), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const line = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max);
const slug = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const isProd = url => PROD_HOSTS.has(url.hostname);

async function fromGithubOrAssets(env, url, path) {
  const ext = path.split('.').pop().toLowerCase();
  if (!TYPES[ext]) return new Response('Not found', { status: 404 });
  const headers = { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Cache-Control': `public, max-age=${CACHE_SECONDS}`, 'X-Content-Type-Options': 'nosniff' };
  const asset = async () => {
    const r = await env.ASSETS.fetch(new Request(url.origin + path));
    return new Response(r.body, { status: r.status, headers });
  };
  if (!isProd(url)) return asset();
  try {
    const r = await fetch(REPO + path, { cf: { cacheTtl: CACHE_SECONDS, cacheEverything: true } });
    if (!r.ok) throw new Error('GitHub ' + r.status);
    return new Response(r.body, { headers });
  } catch (e) {
    return asset();
  }
}

async function readJson(env, url, path) {
  const r = await fromGithubOrAssets(env, url, path);
  if (!r.ok) return null;
  try { return await r.json(); } catch (e) { return null; }
}

// Fixtures, results and table in the shape of data/football.json, which scripts/update_football.py
// writes. Keep the two in step. That file is refreshed twice a day, so once a game should be over
// API-Football is asked at most every 15 minutes, only until it has the result and the new table.
const FOOTBALL_API = 'https://v3.football.api-sports.io';
const FOOTBALL_PAUSE_KEY = 'https://warrenpointtownfc.co.uk/api/football/pause';
const ASK_SECONDS = 900;
const RETRY_SECONDS = 60;
const londonTime = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
const SETTLED = ['FT', 'AET', 'PEN', 'PST', 'CANC', 'ABD', 'AWD', 'WO'];
const GAME_MINUTES = 105;
const club = t => ({ id: t.id, name: t.name, logo: t.logo });

// Minutes since kick-off, on London clocks.
function minutesSince(fixture) {
  const now = londonTime.format(new Date()).replace(' ', 'T');
  return (Date.parse(now + 'Z') - Date.parse(`${fixture.date}T${fixture.time}Z`)) / 60000;
}

function mainLeague(fixtures) {
  const games = {};
  for (const f of fixtures) games[f.leagueId] = (games[f.leagueId] || 0) + 1;
  return Number(Object.keys(games).sort((a, b) => games[b] - games[a])[0]);
}

// The game from the last day whose result, or whose place in the table, is not in the data yet.
function gameToChase(data) {
  const last = data.fixtures.filter(f => minutesSince(f) >= GAME_MINUTES && minutesSince(f) < 1440).pop();
  if (!last) return null;
  if (!SETTLED.includes(last.status)) return last;
  const league = mainLeague(data.fixtures);
  const played = data.fixtures.filter(f => f.leagueId === league && f.status === 'FT').length;
  const row = data.table.find(t => t.id === data.team);
  return last.leagueId === league && row && row.p < played ? last : null;
}

async function askFootballApi(env, path) {
  const r = await fetch(FOOTBALL_API + path, { headers: { 'x-apisports-key': env.API_FOOTBALL_KEY }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error('API-Football ' + r.status);
  const d = await r.json();
  if (d.errors && Object.keys(d.errors).length) throw new Error('API-Football: ' + JSON.stringify(d.errors));
  return d.response;
}

async function liveFootball(env, file) {
  const fixtures = (await askFootballApi(env, `/fixtures?team=${file.team}&season=${file.season}`)).map(f => {
    const [date, time] = londonTime.format(new Date(f.fixture.date)).split(' ');
    return {
      id: f.fixture.id, date, time, status: f.fixture.status.short, venue: f.fixture.venue?.name ?? null, league: f.league.name, leagueId: f.league.id,
      home: club(f.teams.home), away: club(f.teams.away), gh: f.goals.home, ga: f.goals.away,
    };
  }).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  if (!fixtures.length) throw new Error('API-Football returned no fixtures');
  const live = { ...file, fixtures, updated: new Date().toISOString() };
  try {
    const found = (await askFootballApi(env, `/standings?league=${mainLeague(fixtures)}&season=${file.season}`))[0]?.league;
    const group = found?.standings.find(g => g.some(r => r.team.id === file.team));
    if (group) {
      live.tableName = found.name;
      live.table = group.map(r => ({ rank: r.rank, ...club(r.team), p: r.all.played, w: r.all.win, d: r.all.draw, l: r.all.lose, gd: r.goalsDiff, pts: r.points }));
    }
  } catch (e) {
    console.error('table not refreshed', String(e));
  }
  return live;
}

const newer = (a, b) => b && b.season === a.season && Date.parse(b.updated) > Date.parse(a.updated) ? b : a;

// The last answer from API-Football, shared by every Cloudflare location. API-Football turns some
// locations away, so one that can't get through shows what another one fetched.
async function sharedScores(env) {
  if (!env.SCORES) return null;
  try { return await env.SCORES.get('football', { type: 'json', cacheTtl: 60 }); } catch (e) { console.error('shared scores not read', String(e)); return null; }
}

const pauseAsking = seconds => caches.default.put(FOOTBALL_PAUSE_KEY, new Response('1', { headers: { 'Cache-Control': `max-age=${seconds}` } }));

async function football(env, url) {
  const file = await readJson(env, url, '/data/football.json');
  if (!file || !isProd(url)) return file;
  const data = newer(file, await sharedScores(env));
  if (!env.API_FOOTBALL_KEY || !gameToChase(data)) return data;
  if (Date.now() - Date.parse(data.updated) < ASK_SECONDS * 1000) return data;
  if (await caches.default.match(FOOTBALL_PAUSE_KEY)) return data;
  try {
    const live = await liveFootball(env, data);
    if (env.SCORES) await env.SCORES.put('football', JSON.stringify(live));
    else await pauseAsking(ASK_SECONDS);
    return live;
  } catch (e) {
    console.error('using the saved scores', String(e));
    await pauseAsking(RETRY_SECONDS);
    return data;
  }
}

async function footballFeed(env, url) {
  const data = await football(env, url);
  if (!data) return reply(503, false);
  return new Response(JSON.stringify(data), { headers: { 'Content-Type': TYPES.json, 'Cache-Control': `public, max-age=${CACHE_SECONDS}`, 'X-Content-Type-Options': 'nosniff' } });
}

async function contact(request, env, url) {
  if (request.method !== 'POST') return reply(405, false);
  if (request.headers.get('Origin') !== url.origin) return reply(403, false);
  if (!env.MAILER) return reply(503, false);
  let d;
  try {
    const raw = await request.text();
    if (raw.length > 20000) return reply(413, false);
    d = JSON.parse(raw);
  } catch (e) { return reply(400, false); }
  if (!d || typeof d !== 'object') return reply(400, false);
  if (d.website) return reply(200, true);
  const name = line(d.name, 100), email = line(d.email, 200);
  const topic = TOPICS.includes(d.topic) ? d.topic : 'Something else';
  const message = String(d.message ?? '').trim().slice(0, 5000);
  if (!name || !message || !/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(email)) return reply(400, false);
  try {
    const r = await env.MAILER.fetch('https://mailer/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        replyTo: email,
        subject: `Website: ${topic} - ${name}`,
        text: `Name: ${name}\nEmail: ${email}\nAbout: ${topic}\n\n${message}\n\n--\nSent from the contact form on ${url.hostname}. Reply to this email to answer ${name}.`,
      }),
    });
    return reply(r.ok ? 200 : 502, r.ok);
  } catch (e) {
    console.error('contact email failed', String(e));
    return reply(502, false);
  }
}

async function signup(request, env, url) {
  if (request.method !== 'POST') return reply(405, false);
  if (request.headers.get('Origin') !== url.origin) return reply(403, false);
  if (!env.FANS) return reply(503, false);
  let d;
  try {
    const raw = await request.text();
    if (raw.length > 2000) return reply(413, false);
    d = JSON.parse(raw);
  } catch (e) { return reply(400, false); }
  if (!d || typeof d !== 'object') return reply(400, false);
  if (d.website) return reply(200, true);
  try {
    const confirm = confirmationsOn(env, url);
    const result = confirm ? await requestSignup(env, url, d, createEmailSender(env, url), createCrmSync(env)) : await directSignup(env, d);
    return reply(result.ok ? 200 : (result.status || 400), result.ok, result.ok ? { pending: confirm, message: result.message } : { error: result.error });
  } catch (e) {
    console.error('signup failed', String(e));
    return reply(502, false, { error: 'Sign-up storage is not ready yet.' });
  }
}

function noticePage(title, body) {
  return new Response(`<!DOCTYPE html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${title} | Warrenpoint Town FC</title><link href="https://fonts.googleapis.com/css2?family=Bebas+Neue&family=Figtree:wght@400;600&display=swap" rel="stylesheet"><style>body{margin:0;background:#000a3f;color:#fff;font:18px/1.5 Figtree,sans-serif}main{max-width:640px;margin:auto;padding:24px 16px}h1{font:400 42px/1 "Bebas Neue",sans-serif}a{color:#3DC2FF}</style></head><body><main><p><a href="/play">Play It</a></p><h1>${title}</h1>${body}</main></body></html>`, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

async function confirmPage(env, url) {
  if (!env.FANS) return noticePage('Confirm email', '<p>Sign-up storage is not ready yet.</p>');
  try {
    const result = await confirmSignup(env, url.searchParams.get('token') || '', createCrmSync(env));
    return noticePage(result.ok ? 'Email confirmed' : 'Could not confirm', result.ok ? '<p>Thanks. You are on the club email list. You can unsubscribe from any email we send.</p>' : `<p>${result.error}</p>`);
  } catch (e) {
    return noticePage('Confirm email', '<p>Sign-up storage is not ready yet.</p>');
  }
}

async function unsubscribePage(env, url) {
  if (!env.FANS) return noticePage('Unsubscribe', '<p>Sign-up storage is not ready yet.</p>');
  try {
    const result = await unsubscribeSignup(env, url.searchParams.get('token') || '', createEmailSender(env, url), createCrmSync(env), url);
    return noticePage(result.ok ? 'Unsubscribed' : 'Could not unsubscribe', result.ok ? '<p>You have been taken off the club email list. We will not add you again unless you sign up and confirm a new opt-in.</p>' : `<p>${result.error}</p>`);
  } catch (e) {
    return noticePage('Unsubscribe', '<p>Sign-up storage is not ready yet.</p>');
  }
}

async function posterPage(request, env, url, helpers) {
  if (!env.STATS_KEY) return notFound(env, url);
  if (!statsKeyOk(request, env)) {
    return new Response('Authentication required', { status: 401, headers: { 'WWW-Authenticate': 'Basic realm="Play It staff"', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } });
  }
  const fake = new Request(url.origin + '/api/play/poster' + url.search, { headers: request.headers });
  const apiUrl = new URL(fake.url);
  const api = await playApi(fake, env, apiUrl, helpers);
  if (!api || !api.ok) {
    let err = 'Poster is not ready.';
    try { const d = await api.json(); err = d.error || err; } catch (e) {}
    return noticePage('Matchday poster', `<p>${err}</p>`);
  }
  const data = await api.json();
  const match = data.match || {};
  const svg = data.svg || qrSvg(data.url, 320);
  return new Response(`<!DOCTYPE html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Matchday check-in poster | Warrenpoint Town FC</title><style>
  @page{size:A4;margin:16mm}body{margin:0;background:#000D52;color:#fff;font:18px/1.4 Figtree,system-ui,sans-serif;text-align:center}
  main{padding:28px 18px}h1{font:400 64px/0.9 "Bebas Neue",Impact,sans-serif;margin:8px 0} .gold{color:#FFDB7D} .sky{color:#3DC2FF}
  .qr{display:inline-block;background:#fff;padding:16px;border-radius:16px;margin:18px 0} img.crest{width:88px}
  @media print{body{background:#000D52;-webkit-print-color-adjust:exact;print-color-adjust:exact}}
  </style><link href="https://fonts.googleapis.com/css2?family=Bebas+Neue&family=Figtree:wght@600&display=swap" rel="stylesheet"></head>
  <body><main>
  <img class="crest" src="/logo.svg" alt="Warrenpoint Town FC">
  <p class="gold">Milltown matchday check-in</p>
  <h1>SCAN AT THE TURNSTILE</h1>
  <p>Warrenpoint Town v ${String(match.opponent || '').replace(/[<>]/g, '')}</p>
  <p>${String(match.dateLabel || '')} · ${String(match.time || '')}</p>
  <div class="qr">${svg}</div>
  <p>Scan with your phone. One stamp per fan, aged 13 or over.</p>
  <p class="sky">Free to play. Optional club emails stay separate.</p>
  <p>Code valid from ${data.windowBefore} minutes before kick-off until ${data.windowAfter} minutes after.</p>
  <p>This poster code expires at ${String(data.expiresAt || '').replace('T', ' ').slice(0, 16)} UTC. Refresh it on matchday if it has expired.</p>
  <p><a href="/play/poster?match=${encodeURIComponent(match.id || '')}&refresh=1" style="color:#3DC2FF">Refresh matchday code</a></p>
  </main></body></html>`, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } });
}

function icsEscape(s) {
  return String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
}
function icsStamp(date, time) {
  const d = String(date || '').replace(/-/g, '');
  const t = String(time || '15:00').replace(':', '') + '00';
  return `${d}T${t}`;
}
function vevent(fx, teamId, extras) {
  const home = fx.home.id === teamId;
  const opp = home ? fx.away.name : fx.home.name;
  const extra = (extras.matches || []).find(m => m.date === fx.date && (!m.opponent || opp.toLowerCase().includes(String(m.opponent).toLowerCase())));
  const league = (extras.leagueNames && (extras.leagueNames[fx.league] || extras.leagueNames[String(fx.leagueId)])) || fx.league;
  const title = extra && extra.title ? extra.title : `Warrenpoint Town ${home ? 'v' : 'away to'} ${opp}`;
  const loc = fx.venue || (home ? 'Milltown, 88 Upper Dromore Road, Warrenpoint BT34 3PN' : opp);
  const start = icsStamp(fx.date, fx.time);
  const endH = String(Math.min(23, Number(String(fx.time || '15:00').slice(0, 2)) + 2)).padStart(2, '0');
  const end = icsStamp(fx.date, `${endH}:${String(fx.time || '15:00').slice(3, 5)}`);
  const uid = `${fx.date}-${slug(opp)}@warrenpointtownfc.co.uk`;
  return ['BEGIN:VEVENT', `UID:${uid}`, `DTSTAMP:${icsStamp(new Date().toISOString().slice(0, 10), '12:00')}`, `DTSTART;TZID=Europe/London:${start}`, `DTEND;TZID=Europe/London:${end}`, `SUMMARY:${icsEscape(title + ' · ' + league)}`, `DESCRIPTION:${icsEscape(`Warrenpoint Town ${home ? 'v' : 'away to'} ${opp}. ${league}.`)}`, `LOCATION:${icsEscape(loc)}`, 'END:VEVENT'].join('\r\n');
}

async function calendar(env, url) {
  const data = await football(env, url) || { fixtures: [], team: 5355 };
  const extras = await readJson(env, url, '/content/fixtures.json') || { matches: [], leagueNames: {} };
  let list = data.fixtures || [];
  const date = url.searchParams.get('date');
  const opp = (url.searchParams.get('opp') || '').toLowerCase();
  if (date) list = list.filter(f => f.date === date && (!opp || (f.home.name + ' ' + f.away.name).toLowerCase().includes(opp)));
  const body = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Warrenpoint Town FC//Fixtures//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Warrenpoint Town FC fixtures', 'BEGIN:VTIMEZONE', 'TZID:Europe/London', 'END:VTIMEZONE', ...list.map(f => vevent(f, data.team, extras)), 'END:VCALENDAR'].join('\r\n');
  const filename = date ? `wtfc-${date}.ics` : 'wtfc-season.ics';
  return new Response(body, { headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': `attachment; filename="${filename}"`, 'Cache-Control': 'public, max-age=300' } });
}

async function pollStore(env, key, update) {
  if (env.POLLS) {
    const cur = JSON.parse((await env.POLLS.get(key)) || '{"votes":{},"scores":[]}');
    const next = update(cur);
    await env.POLLS.put(key, JSON.stringify(next));
    return next;
  }
  const cur = pollMemory.get(key) || { votes: {}, scores: [] };
  const next = update(cur);
  pollMemory.set(key, next);
  return next;
}

async function polls(request, env, url) {
  const match = line(url.searchParams.get('match') || '', 80);
  if (!match) return reply(400, false, { error: 'match required' });
  const key = 'poll:' + match;
  if (request.method === 'GET') {
    const data = env.POLLS ? JSON.parse((await env.POLLS.get(key)) || '{"votes":{},"scores":[]}') : (pollMemory.get(key) || { votes: {}, scores: [] });
    return new Response(JSON.stringify({ ok: true, store: env.POLLS ? 'kv' : 'memory', ...data }), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  }
  if (request.method !== 'POST') return reply(405, false);
  if (request.headers.get('Origin') !== url.origin) return reply(403, false);
  let d;
  try { d = JSON.parse(await request.text()); } catch (e) { return reply(400, false); }
  if (!d || typeof d !== 'object' || d.website) return reply(d && d.website ? 200 : 400, !!(d && d.website));
  const type = d.type === 'score' ? 'score' : 'motm';
  const next = await pollStore(env, key, cur => {
    const votes = { ...(cur.votes || {}) };
    const scores = Array.isArray(cur.scores) ? cur.scores.slice() : [];
    if (type === 'motm') {
      const player = line(d.player, 60);
      if (player) votes[player] = (votes[player] || 0) + 1;
    } else {
      const home = Number(d.home), away = Number(d.away);
      if (Number.isInteger(home) && Number.isInteger(away) && home >= 0 && away >= 0 && home < 20 && away < 20) scores.push({ home, away });
    }
    return { votes, scores: scores.slice(-500) };
  });
  return new Response(JSON.stringify({ ok: true, store: env.POLLS ? 'kv' : 'memory', ...next }), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}

function xmlEscape(s) {
  return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

async function sitemap(env, url) {
  const news = await readJson(env, url, '/content/news.json') || { articles: [] };
  const partners = await readJson(env, url, '/content/partners.json') || { stories: [] };
  const footballData = await football(env, url) || { fixtures: [], team: 5355 };
  const host = isProd(url) ? 'https://warrenpointtownfc.co.uk' : url.origin;
  const urls = [...PAGES.filter(p => p !== '/404.html')];
  for (const a of news.articles || []) if (a && a.title) urls.push('/news/' + (a.slug || slug(a.title)));
  for (const s of partners.stories || []) if (s && s.name) urls.push('/partners/' + (s.slug || slug(s.name)));
  for (const f of footballData.fixtures || []) {
    const home = f.home.id === footballData.team;
    const opp = home ? f.away.name : f.home.name;
    urls.push('/match/' + f.date + '-' + slug(opp));
  }
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u => `  <url><loc>${xmlEscape(host + u)}</loc></url>`).join('\n')}\n</urlset>\n`;
  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=300' } });
}

function robots(url) {
  const host = isProd(url) ? 'https://warrenpointtownfc.co.uk' : url.origin;
  return new Response(`User-agent: *\nAllow: /\nDisallow: /club-login\nDisallow: /play/stats\nSitemap: ${host}/sitemap.xml\n`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}

function beaconToken(env) {
  return String(env.CF_BEACON_TOKEN || '').replace(/[^A-Za-z0-9]/g, '');
}

function isPreviewHost(url) {
  return url.hostname !== 'warrenpointtownfc.co.uk' && url.hostname !== 'www.warrenpointtownfc.co.uk';
}

async function injectPreview(response, url) {
  if (!response || !isPreviewHost(url)) return response;
  const type = response.headers.get('Content-Type') || '';
  const headers = new Headers(response.headers);
  headers.set('X-Robots-Tag', 'noindex, nofollow');
  if (!type.includes('text/html')) return new Response(response.body, { status: response.status, headers });
  let html = await response.text();
  if (!/name=["']robots["']/i.test(html)) html = html.replace(/<head([^>]*)>/i, '<head$1>\n<meta name="robots" content="noindex, nofollow">');
  const banner = '<div class="wtfc-preview" style="background:#FFDB7D;color:#000D52;text-align:center;font:600 16px Figtree,system-ui,sans-serif;padding:8px 12px">Preview site: entries here are test only</div>';
  html = html.includes('<body') ? html.replace(/<body([^>]*)>/i, `<body$1>\n${banner}`) : banner + html;
  headers.delete('Content-Length');
  return new Response(html, { status: response.status, headers });
}

async function injectBeacon(response, env) {
  const token = beaconToken(env);
  if (!token || !response) return response;
  const type = response.headers.get('Content-Type') || '';
  if (!type.includes('text/html')) return response;
  const html = await response.text();
  const tag = `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token":"${token}"}'></script>`;
  const next = html.includes('</body>') ? html.replace('</body>', tag + '\n</body>') : html + tag;
  const headers = new Headers(response.headers);
  headers.delete('Content-Length');
  return new Response(next, { status: response.status, headers });
}

async function htmlAsset(env, url, file) {
  const r = await env.ASSETS.fetch(new Request(url.origin + file));
  return r;
}

async function withMeta(env, url, file, meta) {
  const r = await htmlAsset(env, url, file);
  if (!r.ok) return r;
  let html = await r.text();
  const tags = [
    `<title>${xmlEscape(meta.title)}</title>`,
    `<meta name="description" content="${xmlEscape(meta.description)}">`,
    `<link rel="canonical" href="${xmlEscape(meta.canonical)}">`,
    `<meta property="og:title" content="${xmlEscape(meta.title)}">`,
    `<meta property="og:description" content="${xmlEscape(meta.description)}">`,
    `<meta property="og:image" content="${xmlEscape(meta.image)}">`,
    `<meta property="og:url" content="${xmlEscape(meta.canonical)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${xmlEscape(meta.title)}">`,
    `<meta name="twitter:description" content="${xmlEscape(meta.description)}">`,
    `<meta name="twitter:image" content="${xmlEscape(meta.image)}">`,
  ].join('\n');
  html = html.replace(/<title>[\s\S]*?<\/title>/, '').replace('</head>', tags + '\n</head>');
  return new Response(html, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=60' } });
}

async function newsPage(env, url, slugPart) {
  const news = await readJson(env, url, '/content/news.json') || { articles: [] };
  const article = (news.articles || []).find(a => (a.slug || slug(a.title)) === slugPart);
  if (!article) return notFound(env, url);
  const host = isProd(url) ? 'https://warrenpointtownfc.co.uk' : url.origin;
  return withMeta(env, url, '/news.html', {
    title: `${article.title} | Warrenpoint Town FC`,
    description: article.summary || article.title,
    canonical: `${host}/news/${slugPart}`,
    image: article.image && article.image.startsWith('http') ? article.image : `${host}${article.image || '/og-image.png'}`,
  });
}

async function partnerPage(env, url, slugPart) {
  const data = await readJson(env, url, '/content/partners.json') || { stories: [] };
  const story = (data.stories || []).find(s => (s.slug || slug(s.name)) === slugPart);
  if (!story) return notFound(env, url);
  const host = isProd(url) ? 'https://warrenpointtownfc.co.uk' : url.origin;
  return withMeta(env, url, '/partner.html', {
    title: `${story.name} | Warrenpoint Town FC`,
    description: story.summary || story.title || story.name,
    canonical: `${host}/partners/${slugPart}`,
    image: `${host}/og-image.png`,
  });
}

async function matchPage(env, url) {
  const id = decodeURIComponent(cleanPath(url.pathname).slice(7));
  const footballData = await football(env, url) || { fixtures: [], team: 5355 };
  const found = (footballData.fixtures || []).some(f => {
    const home = f.home.id === footballData.team;
    const opp = home ? f.away.name : f.home.name;
    return `${f.date}-${slug(opp)}` === id;
  });
  if (!found) return notFound(env, url);
  const host = isProd(url) ? 'https://warrenpointtownfc.co.uk' : url.origin;
  return withMeta(env, url, '/match.html', {
    title: 'Match centre | Warrenpoint Town FC',
    description: 'Score, scorers, line-ups and matchday details for Warrenpoint Town FC.',
    canonical: `${host}${url.pathname}`,
    image: `${host}/og-image.png`,
  });
}

async function notFound(env, url) {
  const r = await env.ASSETS.fetch(new Request(url.origin + '/404.html'));
  const html = r.ok ? await r.text() : '<!DOCTYPE html><html lang="en-GB"><head><meta charset="utf-8"><title>Page not found | Warrenpoint Town FC</title></head><body><h1>Page not found</h1><p><a href="/">Back to the homepage</a></p></body></html>';
  return new Response(html, { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

function cleanPath(pathname) {
  if (pathname.length > 1 && pathname.endsWith('/')) return pathname.slice(0, -1);
  return pathname;
}

async function handle(request, env, ctx) {
  const url = new URL(request.url);
  const path = cleanPath(url.pathname);
  if (path === '/api/football') return footballFeed(env, url);
  if (path === '/api/contact') return contact(request, env, url);
  if (path === '/api/signup') return signup(request, env, url);
  if (path === '/api/signup/confirm') return confirmPage(env, url);
  if (path === '/api/signup/unsubscribe') return unsubscribePage(env, url);
  if (path === '/api/calendar.ics' || path === '/calendar/season.ics') return calendar(env, url);
  if (path === '/api/polls') return polls(request, env, url);
  if (path.startsWith('/api/play')) {
    const play = await playApi(request, env, url, { football, readJson, askFootballApi });
    if (play) {
      if (ctx && request.method === 'GET' && (path === '/api/play/hub' || path === '/api/play/tables')) {
        ctx.waitUntil(autoRescore(env, url, { football, readJson }).catch(e => console.error('auto rescore failed', String(e))));
      }
      return play;
    }
  }
  if (path === '/sitemap.xml') return sitemap(env, url);
  if (path === '/robots.txt') return robots(url);
  if (path.startsWith('/news/') && path !== '/news.html') return newsPage(env, url, decodeURIComponent(path.slice(6)));
  if (path === '/partners') {
    const host = isProd(url) ? 'https://warrenpointtownfc.co.uk' : url.origin;
    return withMeta(env, url, '/partner.html', { title: 'Club partners | Warrenpoint Town FC', description: 'Partner spotlight stories from Warrenpoint Town FC.', canonical: `${host}/partners`, image: `${host}/og-image.png` });
  }
  if (path.startsWith('/partners/')) return partnerPage(env, url, decodeURIComponent(path.slice(10)));
  if (path.startsWith('/match/')) return matchPage(env, url);
  if (path === '/play/stats') return playStats(request, env, url);
  if (path === '/play/xi') return Response.redirect(url.origin + '/play/manager', 301);
  if (path === '/play/confirm') return confirmPage(env, url);
  if (path === '/play/unsubscribe') return unsubscribePage(env, url);
  if (path === '/play/poster') return posterPage(request, env, url, { football, readJson });
  if (path === '/play/prizes' && !prizesEnabled(env)) return notFound(env, url);
  if (path === '/play' || path.startsWith('/play/')) {
    if (request.method === 'GET') await recordPageView(env, path);
    const html = await env.ASSETS.fetch(new Request(url.origin + '/play.html'));
    if (html.ok) return html;
  }

  const repo = repoPath(path);
  if (repo) {
    if (repo.includes('..')) return notFound(env, url);
    return fromGithubOrAssets(env, url, repo);
  }

  const asset = await env.ASSETS.fetch(request);
  if (asset.status !== 404) return asset;
  if (path !== '/' && !path.includes('.')) {
    const htmlTry = await env.ASSETS.fetch(new Request(url.origin + path + '.html'));
    if (htmlTry.ok) return htmlTry;
  }
  return notFound(env, url);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    return injectPreview(await injectBeacon(await handle(request, env, ctx), env), url);
  },
  async scheduled(controller, env, ctx) {
    ctx.waitUntil((async () => {
      const helpers = { football, readJson, askFootballApi };
      const url = new URL('https://warrenpointtownfc.co.uk/');
      helpers.url = url;
      const data = await football(env, url) || { fixtures: [], team: 5355, season: 2026 };
      helpers.play = await readJson(env, url, '/content/play.json') || {};
      helpers.fixturesCms = await readJson(env, url, '/content/fixtures.json') || { matches: [] };
      await backfillMissingWallets(env, helpers.play);
      await rebuildPlaySnapshots(env, data, helpers.play, helpers.fixturesCms);
      await refreshPlayMatchData(env, helpers);
      await rescorePlay(env, url, data, helpers);
    })());
  },
};
