// Play It APIs: daily puzzle, predictor league, Man of the Match, manager challenge, league tables.
// Uses the existing FANS D1 binding. If the new tables are missing, returns a friendly error
// and never throws into /play or match pages.

import { buildTables, invalidateTableCache, loadTables, pointsConfig, predictorPoints, tablesResponse } from './play-tables.js';
import { recordShareEvent } from './play-stats.js';
import { bingoCanVerify, extraConfig, loadFacts, lockFantasySquads, playerPrice, refreshPlayMatchData, scoreExtraGames } from './play-extra.js';
import { afterGamePlay, fansApi, sponsorPublic } from './play-fans-api.js';
import { recordShare, walletSummary, creditScoredPlayers, backfillMissingWallets } from './play-loyalty.js';
import { historyReady } from './play-history.js';
import { rewardsReady } from './play-rewards.js';
import { prizesEnabled, prizeEligible } from './play-prizes.js';

const londonTime = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
const FINISHED = ['FT', 'AET', 'PEN'];
const LIVE = ['1H', '2H', 'HT', 'ET', 'BT', 'P', 'LIVE', 'INT'];
const NICK_A = ['Point', 'Milltown', 'Mourne', 'Navy', 'Sky', 'Gold', 'Town', 'Harbour'];
const NICK_B = ['Fan', 'Picker', 'Captain', 'Keeper', 'Roar', 'Regular', 'Local', 'Voice'];

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const line = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max);
const slug = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const londonNow = () => londonTime.format(new Date()).replace(' ', 'T');
const londonDate = () => londonNow().slice(0, 10);

function kickoffStamp(fx) {
  return `${fx.date}T${fx.time || '15:00'}`;
}
function minutesSinceKick(fx) {
  return (Date.parse(londonNow() + 'Z') - Date.parse(kickoffStamp(fx) + 'Z')) / 60000;
}
function locked(fx) {
  if (!fx) return true;
  if (FINISHED.includes(fx.status) || LIVE.includes(fx.status)) return true;
  return minutesSinceKick(fx) >= 0;
}
function matchId(fx, teamId) {
  const home = fx.home.id === teamId;
  const opp = home ? fx.away.name : fx.home.name;
  return `${fx.date}-${slug(opp)}`;
}
function findFixture(data, id) {
  return (data.fixtures || []).find(f => matchId(f, data.team) === id || id.startsWith(f.date + '-'));
}
function friendlyText(s) {
  return /friendly|friendlies/i.test(String(s || ''));
}
export function isFriendlyFixture(fx, teamId, play, fixturesCms) {
  if (!fx) return false;
  if (friendlyText(fx.league) || friendlyText(fx.leagueType) || friendlyText(fx.type)) return true;
  const id = matchId(fx, teamId);
  const flagged = (play && play.noPointsMatches) || [];
  if (flagged.some(m => m === id || (m && m.date === fx.date && (!m.opponent || String(fx.home.name + ' ' + fx.away.name).toLowerCase().includes(String(m.opponent).toLowerCase()))))) return true;
  const cms = ((fixturesCms && fixturesCms.matches) || []).find(m => m && m.date === fx.date && m.noPoints);
  return !!cms;
}
export function friendlyMatchIds(data, play, fixturesCms) {
  return (data.fixtures || []).filter(f => isFriendlyFixture(f, data.team, play, fixturesCms)).map(f => matchId(f, data.team));
}
function ddmmyyyy(iso) {
  const [y, m, d] = String(iso || '').slice(0, 10).split('-');
  return d && m && y ? `${d}-${m}-${y}` : '';
}

function missingTable(err) {
  return /no such table|D1_ERROR/i.test(String(err && err.message || err));
}
function unavailable() {
  return json(503, { ok: false, unavailable: true, error: 'Play It storage is not ready yet. You can still use the games on this device.' });
}

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

async function ipHash(request, env) {
  const ip = request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || 'local';
  return sha256(`${env.PLAY_SALT || 'wtfc-play'}|${ip.split(',')[0].trim()}`);
}

function cookieId(request) {
  const raw = request.headers.get('Cookie') || '';
  const m = raw.match(/(?:^|;\s*)wtfc_pid=([0-9a-f-]{36})/i);
  return m ? m[1] : '';
}
function headerId(request) {
  const id = line(request.headers.get('X-Play-Id') || '', 36);
  return /^[0-9a-f-]{36}$/i.test(id) ? id : '';
}
function newId() {
  return crypto.randomUUID();
}
function generatedNick() {
  const a = NICK_A[Math.floor(Math.random() * NICK_A.length)];
  const b = NICK_B[Math.floor(Math.random() * NICK_B.length)];
  const n = String(1000 + Math.floor(Math.random() * 9000));
  return `${a} ${b} ${n}`;
}

function looksLikeRealName(nick, squad) {
  const s = nick.trim();
  if (/\b(mr|mrs|miss|ms|sir)\b/i.test(s)) return true;
  const low = s.toLowerCase();
  return (squad || []).some(p => {
    const full = String(p.fullName || '').toLowerCase();
    const name = String(p.name || '').toLowerCase();
    const parts = full.split(/\s+/).filter(Boolean);
    return (full && low === full) || (name && low === name) || (parts.length > 1 && parts.every(part => low.includes(part)));
  });
}

function crudeNick(nick) {
  const t = nick.toLowerCase();
  return /(fuck|shit|cunt|nigg|paki|faggot|hitler|nazi|rape)/i.test(t);
}

function cleanNick(nick, squad) {
  const s = line(nick, 24);
  if (!s || s.length < 3) return { ok: false, error: 'Please choose a nickname of at least 3 characters.' };
  if (!/^[A-Za-z0-9][A-Za-z0-9 '\-]{1,22}[A-Za-z0-9]$/.test(s) && !/^[A-Za-z0-9]{3,24}$/.test(s)) {
    return { ok: false, error: 'Use letters, numbers, spaces or hyphens for your nickname.' };
  }
  if (crudeNick(s)) return { ok: false, error: 'Please choose a different nickname.' };
  if (looksLikeRealName(s, squad)) return { ok: false, error: 'Please use a nickname, not a real name.' };
  return { ok: true, nickname: s };
}

const memoryHits = globalThis.__wtfcCheckinMemory || (globalThis.__wtfcCheckinMemory = new Map());

function memoryLimit(request, limit) {
  const ip = request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || 'local';
  const key = `${ip.split(',')[0].trim()}|${londonNow().slice(0, 13)}|under13`;
  const hits = (memoryHits.get(key) || 0) + 1;
  memoryHits.set(key, hits);
  return hits <= limit;
}

async function rateLimit(env, request, limit) {
  const hash = await ipHash(request, env);
  const bucket = londonNow().slice(0, 13);
  const row = await env.FANS.prepare('SELECT hits FROM play_rate WHERE ip_hash = ?1 AND bucket = ?2').bind(hash, bucket).first();
  const hits = (row && row.hits) || 0;
  if (hits >= limit) return false;
  await env.FANS.prepare('INSERT INTO play_rate (ip_hash, bucket, hits) VALUES (?1, ?2, 1) ON CONFLICT(ip_hash, bucket) DO UPDATE SET hits = hits + 1').bind(hash, bucket).run();
  return true;
}

async function ensurePlayer(env, request, squad, nickname) {
  const now = new Date().toISOString();
  let id = cookieId(request) || headerId(request);
  if (id) {
    const row = await env.FANS.prepare('SELECT player_id, nickname FROM play_players WHERE player_id = ?1').bind(id).first();
    if (row) {
      await env.FANS.prepare('UPDATE play_players SET last_seen_at = ?1 WHERE player_id = ?2').bind(now, id).run();
      return { id, nickname: row.nickname, created: false };
    }
  }
  id = id || newId();
  const nick = nickname || generatedNick();
  await env.FANS.prepare('INSERT INTO play_players (player_id, nickname, created_at, last_seen_at) VALUES (?1, ?2, ?3, ?3)').bind(id, nick, now).run();
  return { id, nickname: nick, created: true };
}

function withCookie(response, id, url) {
  const secure = url.protocol === 'https:' ? '; Secure' : '';
  response.headers.append('Set-Cookie', `wtfc_pid=${id}; Path=/; Max-Age=31536000; SameSite=Lax; HttpOnly${secure}`);
  return response;
}

async function readBody(request) {
  const raw = await request.text();
  if (raw.length > 4000) return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}

function originOk(request, url) {
  const origin = request.headers.get('Origin');
  return !origin || origin === url.origin;
}

function hashDay(date) {
  let h = 2166136261;
  for (const c of date) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function pick(list, seed) {
  return list[seed % list.length];
}

function playerClues(p) {
  const clues = [];
  if (p.number != null) clues.push(`Squad number ${p.number}`);
  if (p.position) clues.push(`Listed as a ${p.position.toLowerCase()}`);
  if (p.apps != null) clues.push(`${p.apps} appearances this season`);
  if (p.goals) clues.push(`${p.goals} goal${p.goals === 1 ? '' : 's'} this season`);
  if (p.captain) clues.push('Club captain');
  if (p.cleanSheets) clues.push(`${p.cleanSheets} clean sheet${p.cleanSheets === 1 ? '' : 's'} this season`);
  if (p.minutes) clues.push(`${p.minutes} minutes played this season`);
  return clues;
}

function buildPuzzle(date, squad, play) {
  const seed = hashDay(date);
  const players = (squad.players || []).filter(p => p && p.name && !p.noCard);
  const kind = seed % 3;
  if (kind === 0 && players.length >= 4) {
    const player = pick(players, seed);
    const clues = playerClues(player);
    const use = [clues[seed % clues.length], clues[(seed >> 3) % clues.length], clues[(seed >> 6) % clues.length]].filter((c, i, a) => c && a.indexOf(c) === i);
    while (use.length < 3 && clues.length) {
      const next = clues[use.length % clues.length];
      if (!use.includes(next)) use.push(next); else break;
    }
    const options = [player.name];
    for (let i = 1; options.length < 4 && i < players.length + 4; i++) {
      const other = pick(players, seed + i * 17).name;
      if (!options.includes(other)) options.push(other);
    }
    options.sort((a, b) => ((hashDay(date + a) % 97) - (hashDay(date + b) % 97)));
    return { date, type: 'guess', title: 'Guess the player', prompt: 'Who is this Warrenpoint Town player?', clues: use.slice(0, 3), options, answer: player.name };
  }
  if (kind === 1 && players.length >= 2) {
    const stats = ['goals', 'apps', 'minutes', 'cleanSheets'];
    const stat = pick(stats, seed);
    let a = pick(players, seed), b = pick(players, seed >> 4);
    if (a.name === b.name) b = players[(players.indexOf(a) + 1) % players.length];
    const va = Number(a[stat]) || 0, vb = Number(b[stat]) || 0;
    if (va === vb) {
      const richer = players.find(p => (Number(p[stat]) || 0) !== va) || b;
      b = richer;
    }
    const labels = { goals: 'goals this season', apps: 'appearances this season', minutes: 'minutes this season', cleanSheets: 'clean sheets this season' };
    const left = va >= (Number(b[stat]) || 0) ? a : b;
    const right = left === a ? b : a;
    return {
      date, type: 'higher', title: 'Higher or lower',
      prompt: `Who has more ${labels[stat]}?`,
      left: { name: left.name, value: Number(left[stat]) || 0 },
      right: { name: right.name, stat: labels[stat] },
      answer: (Number(left[stat]) || 0) >= (Number(right[stat]) || 0) ? left.name : right.name,
    };
  }
  const live = (play.historyQuestions || []).filter(q => q && q.verified && !q.needsConfirmation && q.question && q.answer && (q.options || []).length);
  const q = live.length ? pick(live, seed) : { question: 'In which year was Warrenpoint Town FC founded?', options: ['1979', '1987', '1993', '2001'], answer: '1987' };
  return { date, type: 'history', title: 'Club history', prompt: q.question, options: q.options, answer: q.answer };
}

function publicPuzzle(p) {
  const { answer, ...rest } = p;
  return rest;
}

function resultPoints(predHome, predAway, gh, ga, teamHome, cfg) {
  const pH = teamHome ? predHome : predAway;
  const pA = teamHome ? predAway : predHome;
  // Predictions are stored as Warrenpoint Town goals then opponent goals.
  return predictorPoints(pH, pA, gh, ga, cfg);
}

function townScore(fx, teamId) {
  const home = fx.home.id === teamId;
  return { home: home ? fx.gh : fx.ga, away: home ? fx.ga : fx.gh, townHome: home };
}

async function scorePredictions(env, data, play, fixturesCms) {
  const cfg = pointsConfig(play);
  const rows = (await env.FANS.prepare('SELECT player_id, match_id, home_goals, away_goals, points FROM predictions WHERE points IS NULL').all()).results || [];
  const stmts = [];
  const scoredMatches = new Set();
  for (const row of rows) {
    const fx = findFixture(data, row.match_id);
    if (!fx || !FINISHED.includes(fx.status) || fx.gh == null || fx.ga == null) continue;
    if (isFriendlyFixture(fx, data.team, play, fixturesCms)) continue;
    const score = townScore(fx, data.team);
    const pts = resultPoints(row.home_goals, row.away_goals, score.home, score.away, true, cfg);
    stmts.push(env.FANS.prepare('UPDATE predictions SET points = ?1 WHERE player_id = ?2 AND match_id = ?3').bind(pts, row.player_id, row.match_id));
    scoredMatches.add(row.match_id);
  }
  if (stmts.length) await env.FANS.batch(stmts);
  if (stmts.length) {
    await invalidateTableCache(env);
    for (const mid of scoredMatches) await creditScoredPlayers(env, play, 'predict', mid);
  }
}

function monthKey(date) {
  return String(date || '').slice(0, 7);
}

async function leaderboard(env, data, scope, month, play, fixturesCms) {
  const finished = (data.fixtures || []).filter(f => FINISHED.includes(f.status) && !isFriendlyFixture(f, data.team, play, fixturesCms)).map(f => matchId(f, data.team));
  const wanted = scope === 'month' ? finished.filter(id => id.startsWith(month || londonDate().slice(0, 7))) : finished;
  if (!wanted.length) return [];
  const placeholders = wanted.map((_, i) => `?${i + 1}`).join(',');
  const rows = (await env.FANS.prepare(
    `SELECT p.player_id, pl.nickname, SUM(COALESCE(p.points, 0)) AS pts, COUNT(*) AS played
     FROM predictions p JOIN play_players pl ON pl.player_id = p.player_id
     WHERE p.match_id IN (${placeholders})
     GROUP BY p.player_id, pl.nickname
     ORDER BY pts DESC, played DESC, pl.nickname ASC LIMIT 50`
  ).bind(...wanted).all()).results || [];
  return rows.map((r, i) => ({ rank: i + 1, nickname: r.nickname, points: r.pts, played: r.played }));
}

function normName(s) {
  return String(s || '').toLowerCase().replace(/[^a-z]/g, '');
}
function samePlayer(a, b) {
  const A = normName(a), B = normName(b);
  if (!A || !B) return false;
  return A === B || A.endsWith(B) || B.endsWith(A);
}

async function fetchLineup(env, url, data, fx, helpers) {
  const cms = await helpers.readJson(env, url, '/content/matches.json') || { matches: [] };
  const home = fx.home.id === data.team;
  const opp = home ? fx.away.name : fx.home.name;
  const detail = (cms.matches || []).find(m => m.date === fx.date && (!m.opponent || opp.toLowerCase().includes(String(m.opponent).toLowerCase().split(' ')[0])));
  if (detail && (detail.lineup || []).length) return detail.lineup;
  try {
    const saved = await env.FANS.prepare('SELECT facts_json FROM play_match_facts WHERE match_id = ?1').bind(matchId(fx, data.team)).first();
    const facts = saved && saved.facts_json ? JSON.parse(saved.facts_json) : null;
    return (facts && facts.lineup) || [];
  } catch (e) {
    return [];
  }
}

async function scoreManagers(env, url, data, helpers) {
  helpers = helpers || {};
  const rows = (await env.FANS.prepare('SELECT player_id, match_id, picks_json, hits FROM manager_picks WHERE hits IS NULL').all()).results || [];
  const stmts = [];
  const scoredMatches = new Set();
  const lineups = new Map();
  for (const row of rows) {
    const fx = findFixture(data, row.match_id);
    if (!fx || !FINISHED.includes(fx.status)) continue;
    if (isFriendlyFixture(fx, data.team, helpers.play, helpers.fixturesCms)) continue;
    if (!lineups.has(row.match_id)) lineups.set(row.match_id, await fetchLineup(env, url, data, fx, helpers));
    const lineup = lineups.get(row.match_id) || [];
    if (!lineup.length) continue;
    let picks = [];
    try { picks = JSON.parse(row.picks_json); } catch (e) { picks = []; }
    const hits = picks.filter(p => lineup.some(n => samePlayer(p, n))).length;
    stmts.push(env.FANS.prepare('UPDATE manager_picks SET hits = ?1 WHERE player_id = ?2 AND match_id = ?3').bind(hits, row.player_id, row.match_id));
    scoredMatches.add(row.match_id);
  }
  if (stmts.length) await env.FANS.batch(stmts);
  if (stmts.length) {
    await invalidateTableCache(env);
    for (const mid of scoredMatches) await creditScoredPlayers(env, helpers.play, 'manager', mid);
  }
}

function nextOpen(data) {
  return (data.fixtures || []).filter(f => !FINISHED.includes(f.status) && !LIVE.includes(f.status) && minutesSinceKick(f) < 0)
    .sort((a, b) => kickoffStamp(a).localeCompare(kickoffStamp(b)))[0] || null;
}
function nextCompetitive(data, play, fixturesCms) {
  return (data.fixtures || []).filter(f => !FINISHED.includes(f.status) && !LIVE.includes(f.status) && minutesSinceKick(f) < 0 && !isFriendlyFixture(f, data.team, play, fixturesCms))
    .sort((a, b) => kickoffStamp(a).localeCompare(kickoffStamp(b)))[0] || null;
}
function nextHome(data) {
  return (data.fixtures || []).filter(f => f.home.id === data.team && !FINISHED.includes(f.status) && minutesSinceKick(f) < 0)
    .sort((a, b) => kickoffStamp(a).localeCompare(kickoffStamp(b)))[0] || null;
}
function lastFinished(data) {
  return (data.fixtures || []).filter(f => FINISHED.includes(f.status)).sort((a, b) => kickoffStamp(b).localeCompare(kickoffStamp(a)))[0] || null;
}

function publicMatch(fx, teamId, play, fixturesCms) {
  if (!fx) return null;
  const home = fx.home.id === teamId;
  const opp = home ? fx.away : fx.home;
  return {
    id: matchId(fx, teamId),
    date: fx.date,
    dateLabel: ddmmyyyy(fx.date),
    time: fx.time,
    status: fx.status,
    home,
    opponent: opp.name,
    logo: opp.logo,
    league: fx.league,
    leagueType: fx.leagueType || '',
    venue: fx.venue,
    friendly: isFriendlyFixture(fx, teamId, play, fixturesCms),
    locked: locked(fx),
    finished: FINISHED.includes(fx.status),
    gh: fx.gh,
    ga: fx.ga,
    townHome: home ? fx.gh : fx.ga,
    townAway: home ? fx.ga : fx.gh,
  };
}

function motmOpen(fx, hours) {
  if (!fx || !FINISHED.includes(fx.status)) return { open: false, reason: 'Man of the Match opens at full time.' };
  const closeAfter = 105 + (Number(hours) || 48) * 60;
  if (minutesSinceKick(fx) > closeAfter) return { open: false, reason: 'Man of the Match voting has closed.' };
  return { open: true, reason: '' };
}

async function savedFootball(env, url, helpers) {
  if (helpers.readJson) {
    const file = await helpers.readJson(env, url, '/data/football.json');
    if (file && Array.isArray(file.fixtures)) return file;
  }
  return helpers.football ? helpers.football(env, url) : null;
}

async function hubPlayerState(env, playerId, matchId, today, week) {
  try {
    return await env.FANS.prepare(
      `SELECT
         (SELECT streak FROM puzzle_results WHERE player_id = ?1 ORDER BY puzzle_date DESC LIMIT 1) AS streak,
         (SELECT 1 FROM puzzle_results WHERE player_id = ?1 AND puzzle_date = ?2 LIMIT 1) AS today_puzzle,
         (SELECT 1 FROM predictions WHERE player_id = ?1 AND match_id = ?3 LIMIT 1) AS pred,
         (SELECT 1 FROM manager_picks WHERE player_id = ?1 AND match_id = ?3 LIMIT 1) AS man,
         (SELECT 1 FROM scorer_picks WHERE player_id = ?1 AND match_id = ?3 LIMIT 1) AS scorer,
         (SELECT points FROM scorer_picks WHERE player_id = ?1 AND match_id = ?3 LIMIT 1) AS scorer_points,
         (SELECT 1 FROM bingo_picks WHERE player_id = ?1 AND match_id = ?3 LIMIT 1) AS bingo,
         (SELECT 1 FROM fantasy_squads WHERE player_id = ?1 LIMIT 1) AS fantasy,
         (SELECT 1 FROM puzzle_results WHERE player_id = ?1 AND puzzle_date >= ?4 LIMIT 1) AS week_puzzle,
         (SELECT 1 FROM predictions WHERE player_id = ?1 AND created_at >= ?4 LIMIT 1) AS week_pred,
         (SELECT 1 FROM manager_picks WHERE player_id = ?1 AND created_at >= ?4 LIMIT 1) AS week_man,
         (SELECT 1 FROM bingo_picks WHERE player_id = ?1 AND events_json LIKE '%clean-sheet%' AND points > 0 LIMIT 1) AS clean`
    ).bind(playerId, today, matchId || '', week).first();
  } catch (e) {
    if (!missingTable(e)) throw e;
    return null;
  }
}

export async function playApi(request, env, url, helpers) {
  const path = url.pathname.replace(/\/$/, '') || '/';
  if (!path.startsWith('/api/play')) return null;

  const hubStarted = Date.now();
  const needsSquad = !['/api/play/hub', '/api/play/tables', '/api/play/status'].includes(path);
  const [footballData, squadData, playData, fixturesData] = await Promise.all([
    savedFootball(env, url, helpers),
    needsSquad ? helpers.readJson(env, url, '/content/squad.json') : Promise.resolve({ players: [] }),
    helpers.readJson(env, url, '/content/play.json'),
    helpers.readJson(env, url, '/content/fixtures.json'),
  ]);
  const football = footballData || { fixtures: [], team: 5355, season: 2026 };
  const squad = squadData || { players: [] };
  const play = playData || {};
  const fixturesCms = fixturesData || { matches: [] };
  helpers = { ...helpers, play, fixturesCms, url };

  if (path === '/api/play/hub' && request.method === 'GET') {
    const started = hubStarted;
    const next = nextCompetitive(football, play, fixturesCms) || nextOpen(football);
    const playerId = cookieId(request) || headerId(request);
    const week = (() => {
      const today = londonDate();
      const d = new Date(today + 'T12:00:00Z');
      d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
      return d.toISOString().slice(0, 10);
    })();
    let fansWeek = 0, streak = 0, badges = [], fullHouse = false, games = {};
    let podium = [], me = null, wallet = null;
    if (env.FANS) {
      try {
        const mid = next ? matchId(next, football.team) : '';
        const month = londonDate().slice(0, 7);
        const [weekCount, playerBits, snap, walletBits] = await Promise.all([
          env.FANS.prepare(
            `SELECT COUNT(*) AS n FROM (
               SELECT player_id FROM puzzle_results WHERE puzzle_date >= ?1
               UNION SELECT player_id FROM predictions WHERE created_at >= ?1
               UNION SELECT player_id FROM manager_picks WHERE created_at >= ?1
               UNION SELECT player_id FROM scorer_picks WHERE created_at >= ?1
               UNION SELECT player_id FROM bingo_picks WHERE created_at >= ?1
               UNION SELECT player_id FROM fantasy_squads WHERE updated_at >= ?1
             )`
          ).bind(week).first().catch(async e => {
            if (!missingTable(e)) throw e;
            const rows = await Promise.all([
              env.FANS.prepare('SELECT DISTINCT player_id FROM puzzle_results WHERE puzzle_date >= ?1').bind(week).all(),
              env.FANS.prepare('SELECT DISTINCT player_id FROM predictions WHERE created_at >= ?1').bind(week).all(),
              env.FANS.prepare('SELECT DISTINCT player_id FROM manager_picks WHERE created_at >= ?1').bind(week).all(),
            ]);
            const ids = new Set();
            for (const block of rows) for (const r of block.results || []) if (r.player_id) ids.add(r.player_id);
            return { n: ids.size };
          }),
          playerId ? hubPlayerState(env, playerId, mid, londonDate(), week) : Promise.resolve(null),
          loadTables(env, football, play, 'month', month, friendlyMatchIds(football, play, fixturesCms)),
          playerId ? walletSummary(env, playerId, play) : Promise.resolve(null),
        ]);
        fansWeek = Number(weekCount && weekCount.n) || 0;
        if (playerId && playerBits) {
          const todayPuzzle = !!playerBits.today_puzzle;
          const pred = !!playerBits.pred;
          const man = !!playerBits.man;
          const scorer = !!playerBits.scorer;
          const bingo = !!playerBits.bingo;
          const fantasy = !!playerBits.fantasy;
          streak = Number(playerBits.streak) || 0;
          games = {
            puzzle: { done: todayPuzzle, label: todayPuzzle ? 'Done today' : 'New' },
            predict: { done: pred, label: pred ? 'Saved' : 'Open' },
            manager: { done: man, label: man ? 'Saved' : 'Open' },
            scorer: { done: scorer, label: scorer ? 'Saved' : 'Open' },
            fantasy: { done: fantasy, label: fantasy ? 'Squad saved' : 'New' },
            bingo: { done: bingo, label: bingo ? 'Saved' : 'Open' },
          };
          const played = [todayPuzzle || playerBits.week_puzzle, pred || playerBits.week_pred, man || playerBits.week_man, scorer, fantasy, bingo];
          fullHouse = played.every(Boolean);
          if (Number(playerBits.scorer_points) > 0) badges.push('First Blood');
          if (fullHouse) badges.push('Full House');
          if (playerBits.clean) badges.push('Clean Sheet');
        }
        if (snap && snap.games) {
          const shown = tablesResponse(snap, 'shield', playerId, play);
          podium = (shown.board || []).slice(0, 3);
          me = shown.me;
          if (me && me.rank <= 10) badges.push('Shield top 10');
        }
        wallet = walletBits;
      } catch (e) {
        if (!missingTable(e)) console.error('play hub failed', String(e));
      }
    }
    const hubMs = Date.now() - started;
    console.log(JSON.stringify({ playTiming: 'hub', ms: hubMs }));
    const hubResponse = json(200, {
      wallet,
      ok: true,
      fansWeek,
      streak,
      badges,
      fullHouse,
      games,
      podium,
      me,
      next: publicMatch(next, football.team, play, fixturesCms),
      kickoff: next ? `${next.date}T${(next.time || '15:00')}:00` : '',
      puzzleEnds: (() => { const d = new Date(londonDate() + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10) + 'T00:00:00'; })(),
      timeZone: 'Europe/London',
      weekStart: week,
      serverMs: hubMs,
    });
    hubResponse.headers.set('Server-Timing', `hub;dur=${hubMs}`);
    return hubResponse;
  }

  if (path === '/api/play/status' && request.method === 'GET') {
    const next = nextOpen(football);
    const home = nextHome(football);
    const last = lastFinished(football);
    let store = 'missing';
    if (env.FANS) {
      try {
        await env.FANS.prepare('SELECT 1 FROM play_players LIMIT 1').first();
        store = 'd1';
      } catch (e) {
        store = missingTable(e) ? 'missing' : 'error';
      }
    }
    return json(200, {
      ok: true,
      store,
      today: londonDate(),
      todayLabel: ddmmyyyy(londonDate()),
      next: publicMatch(next, football.team, play, fixturesCms),
      nextHome: publicMatch(home, football.team, play, fixturesCms),
      last: publicMatch(last, football.team, play, fixturesCms),
      points: pointsConfig(play),
      prizesEnabled: prizesEnabled(env),
      features: { history: historyReady(play), rewards: rewardsReady(play) },
      sponsors: {
        puzzle: { name: play.puzzleSponsorName || '', logo: play.puzzleSponsorLogo || '' },
        predictor: { name: play.predictorSponsorName || '', logo: play.predictorSponsorLogo || '' },
        manager: { name: play.managerSponsorName || '', logo: play.managerSponsorLogo || '' },
        shield: { name: play.shieldSponsorName || '', logo: play.shieldSponsorLogo || '' },
        scorer: { name: play.scorerSponsorName || '', logo: play.scorerSponsorLogo || '' },
        fantasy: { name: play.fantasySponsorName || '', logo: play.fantasySponsorLogo || '' },
        bingo: { name: play.bingoSponsorName || '', logo: play.bingoSponsorLogo || '' },
      },
      motmWindowHours: Number(play.motmWindowHours) || 48,
      manager: {
        name: play.managerName || 'Gary Boyle',
        photo: play.managerPhoto || '/img/play/gary-boyle-420.webp',
        fallback: play.managerPhotoFallback || '/img/play/gary-boyle-900.webp',
        hook: play.managerHook || 'Think like the gaffer',
      },
    });
  }

  const gradePuzzle = async () => {
    const puzzle = buildPuzzle(londonDate(), squad, play);
    if (request.method === 'GET') {
      return json(200, { ok: true, store: 'local', puzzle: publicPuzzle(puzzle), todayLabel: ddmmyyyy(londonDate()), error: 'Play It storage is not ready yet. Your streak will stay on this device.' });
    }
    if (request.method !== 'POST') return json(405, { ok: false });
    const body = await readBody(request);
    if (!body || body.website) return json(body && body.website ? 200 : 400, { ok: !!(body && body.website) });
    const guess = line(body.guess, 80);
    const correct = guess.toLowerCase() === String(puzzle.answer).toLowerCase();
    return json(200, { ok: true, store: 'local', correct, answer: puzzle.answer, streak: 1 });
  };

  if (!env.FANS) {
    if (path === '/api/play/puzzle') return gradePuzzle();
    return unavailable();
  }

  try {
    await env.FANS.prepare('SELECT 1 FROM play_players LIMIT 1').first();
  } catch (e) {
    if (path === '/api/play/puzzle') {
      const graded = await gradePuzzle();
      return graded;
    }
    return unavailable();
  }

  try {
    if (request.method === 'POST' && !originOk(request, url)) return json(403, { ok: false, error: 'Forbidden' });

    if (path === '/api/play/session') {
      if (request.method === 'GET') {
        const player = await ensurePlayer(env, request, squad.players);
        return withCookie(json(200, { ok: true, playerId: player.id, nickname: player.nickname }), player.id, url);
      }
      if (request.method !== 'POST') return json(405, { ok: false });
      if (!(await rateLimit(env, request, 40))) return json(429, { ok: false, error: 'Please wait a moment and try again.' });
      const body = await readBody(request) || {};
      if (body.website) return json(200, { ok: true });
      const player = await ensurePlayer(env, request, squad.players);
      if (body.nickname) {
        const checked = cleanNick(body.nickname, squad.players);
        if (!checked.ok) return json(400, checked);
        await env.FANS.prepare('UPDATE play_players SET nickname = ?1, last_seen_at = ?2 WHERE player_id = ?3').bind(checked.nickname, new Date().toISOString(), player.id).run();
        player.nickname = checked.nickname;
        await invalidateTableCache(env);
      }
      return withCookie(json(200, { ok: true, playerId: player.id, nickname: player.nickname }), player.id, url);
    }

    if (path === '/api/play/puzzle') {
      const date = londonDate();
      const puzzle = buildPuzzle(date, squad, play);
      if (request.method === 'GET') {
        const id = cookieId(request) || headerId(request);
        let saved = null, streak = 0;
        if (id) {
          saved = await env.FANS.prepare('SELECT solved, attempts, streak FROM puzzle_results WHERE player_id = ?1 AND puzzle_date = ?2').bind(id, date).first();
          if (saved) saved.answer = puzzle.answer;
          const last = await env.FANS.prepare('SELECT puzzle_date, streak FROM puzzle_results WHERE player_id = ?1 ORDER BY puzzle_date DESC LIMIT 1').bind(id).first();
          streak = last ? last.streak : 0;
        }
        return json(200, { ok: true, store: 'd1', puzzle: publicPuzzle(puzzle), todayLabel: ddmmyyyy(date), saved, streak, points: pointsConfig(play), sponsors: { name: play.puzzleSponsorName || '', logo: play.puzzleSponsorLogo || '' }, challenge: sponsorPublic(play, 'puzzle'), prizesEnabled: prizesEnabled(env) && prizeEligible('puzzle') });
      }
      if (request.method !== 'POST') return json(405, { ok: false });
      if (!(await rateLimit(env, request, 30))) return json(429, { ok: false, error: 'Please wait a moment and try again.' });
      const body = await readBody(request);
      if (!body || body.website) return json(body && body.website ? 200 : 400, { ok: !!(body && body.website) });
      const player = await ensurePlayer(env, request, squad.players);
      const existing = await env.FANS.prepare('SELECT solved, attempts, streak FROM puzzle_results WHERE player_id = ?1 AND puzzle_date = ?2').bind(player.id, date).first();
      if (existing) {
        return withCookie(json(200, { ok: true, already: true, correct: !!existing.solved, answer: puzzle.answer, streak: existing.streak, nickname: player.nickname }), player.id, url);
      }
      const guess = line(body.guess, 80);
      const correct = guess.toLowerCase() === String(puzzle.answer).toLowerCase();
      const yesterday = new Date(Date.parse(date + 'T12:00:00Z') - 86400000).toISOString().slice(0, 10);
      const prev = await env.FANS.prepare('SELECT streak FROM puzzle_results WHERE player_id = ?1 AND puzzle_date = ?2').bind(player.id, yesterday).first();
      const streak = (prev ? prev.streak : 0) + 1;
      await env.FANS.prepare('INSERT INTO puzzle_results (player_id, puzzle_date, solved, attempts, streak, created_at) VALUES (?1, ?2, ?3, 1, ?4, ?5)').bind(player.id, date, correct ? 1 : 0, streak, new Date().toISOString()).run();
      await invalidateTableCache(env);
      try { await rebuildPlaySnapshots(env, football, play, fixturesCms); } catch (e) { console.error('snapshot rebuild after puzzle failed', String(e)); }
      const extra = { correct, roundId: date, source: 'puzzle' };
      try { await afterGamePlay(env, play, player.id, 'puzzle', extra); } catch (e) { console.error('loyalty after puzzle failed', String(e)); }
      return withCookie(json(200, { ok: true, correct, answer: puzzle.answer, streak, nickname: player.nickname, challenge: extra.challenge || null }), player.id, url);
    }

    if (path === '/api/play/predict') {
      const id = line(url.searchParams.get('match') || '', 80);
      const fx = id ? findFixture(football, id) : nextCompetitive(football, play, fixturesCms);
      if (request.method === 'GET') {
        const scope = url.searchParams.get('board') || '';
        if (scope === 'month' || scope === 'season') {
          const month = url.searchParams.get('month') || londonDate().slice(0, 7);
          return json(200, { ok: true, board: await leaderboard(env, football, scope, month, play, fixturesCms), month });
        }
        const playerId = cookieId(request) || headerId(request);
        const match = publicMatch(fx, football.team, play, fixturesCms);
        let mine = null;
        if (playerId && match) mine = await env.FANS.prepare('SELECT home_goals, away_goals, points FROM predictions WHERE player_id = ?1 AND match_id = ?2').bind(playerId, match.id).first();
        return json(200, { ok: true, match, mine, nextHome: publicMatch(nextHome(football), football.team, play, fixturesCms), points: pointsConfig(play), sponsors: { name: play.predictorSponsorName || '', logo: play.predictorSponsorLogo || '' }, challenge: sponsorPublic(play, 'predictor') });
      }
      if (request.method !== 'POST') return json(405, { ok: false });
      if (!(await rateLimit(env, request, 20))) return json(429, { ok: false, error: 'Please wait a moment and try again.' });
      const body = await readBody(request);
      if (!body || body.website) return json(body && body.website ? 200 : 400, { ok: !!(body && body.website) });
      const target = findFixture(football, line(body.match, 80)) || fx;
      if (!target) return json(400, { ok: false, error: 'No match to predict.' });
      if (isFriendlyFixture(target, football.team, play, fixturesCms)) return json(409, { ok: false, error: 'Friendly: no points.' });
      if (locked(target)) return json(409, { ok: false, error: 'Predictions locked at kick-off.' });
      const home = Number(body.home), away = Number(body.away);
      if (![home, away].every(n => Number.isInteger(n) && n >= 0 && n < 20)) return json(400, { ok: false, error: 'Enter a score from 0 to 19.' });
      const player = await ensurePlayer(env, request, squad.players);
      const mid = matchId(target, football.team);
      const now = new Date().toISOString();
      await env.FANS.prepare('INSERT INTO predictions (player_id, match_id, home_goals, away_goals, points, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, NULL, ?5, ?5) ON CONFLICT(player_id, match_id) DO UPDATE SET home_goals = ?3, away_goals = ?4, points = NULL, updated_at = ?5').bind(player.id, mid, home, away, now).run();
      await invalidateTableCache(env);
      const extra = { home, away, finished: false, matchId: mid, source: 'predict' };
      try { await afterGamePlay(env, play, player.id, 'predict', extra); } catch (e) { console.error('loyalty after predict failed', String(e)); }
      return withCookie(json(200, { ok: true, match: publicMatch(target, football.team, play, fixturesCms), home, away, nickname: player.nickname, challenge: extra.challenge || null }), player.id, url);
    }

    if (path === '/api/play/motm') {
      const id = line(url.searchParams.get('match') || '', 80);
      const fx = findFixture(football, id);
      if (!fx) return json(404, { ok: false, error: 'Match not found.' });
      const windowHours = Number(play.motmWindowHours) || 48;
      const state = motmOpen(fx, windowHours);
      if (request.method === 'GET') {
        const votes = {};
        const rows = (await env.FANS.prepare('SELECT player_name, COUNT(*) AS n FROM motm_votes WHERE match_id = ?1 GROUP BY player_name').bind(matchId(fx, football.team)).all()).results || [];
        for (const r of rows) votes[r.player_name] = r.n;
        const playerId = cookieId(request) || headerId(request);
        const mine = playerId ? await env.FANS.prepare('SELECT player_name FROM motm_votes WHERE player_id = ?1 AND match_id = ?2').bind(playerId, matchId(fx, football.team)).first() : null;
        return json(200, { ok: true, open: state.open, reason: state.reason, votes, mine: mine && mine.player_name, windowHours });
      }
      if (request.method !== 'POST') return json(405, { ok: false });
      if (!state.open) return json(409, { ok: false, error: state.reason });
      if (!(await rateLimit(env, request, 20))) return json(429, { ok: false, error: 'Please wait a moment and try again.' });
      const body = await readBody(request);
      if (!body || body.website) return json(body && body.website ? 200 : 400, { ok: !!(body && body.website) });
      const name = line(body.player, 60);
      const allowed = (squad.players || []).some(p => p && p.name === name && !p.noCard);
      if (!allowed) return json(400, { ok: false, error: 'Pick a player from the squad list.' });
      const player = await ensurePlayer(env, request, squad.players);
      const mid = matchId(fx, football.team);
      const existing = await env.FANS.prepare('SELECT player_name FROM motm_votes WHERE player_id = ?1 AND match_id = ?2').bind(player.id, mid).first();
      if (existing) return withCookie(json(409, { ok: false, error: 'You have already voted in this poll.', mine: existing.player_name }), player.id, url);
      await env.FANS.prepare('INSERT INTO motm_votes (player_id, match_id, player_name, created_at) VALUES (?1, ?2, ?3, ?4)').bind(player.id, mid, name, new Date().toISOString()).run();
      return withCookie(json(200, { ok: true, mine: name }), player.id, url);
    }

    if (path === '/api/play/manager') {
      const id = line(url.searchParams.get('match') || '', 80);
      const fx = id ? findFixture(football, id) : nextCompetitive(football, play, fixturesCms);
      if (request.method === 'GET') {
        const playerId = cookieId(request) || headerId(request);
        const match = publicMatch(fx, football.team, play, fixturesCms);
        let mine = null, last = null, lineup = [];
        if (playerId && match) {
          mine = await env.FANS.prepare('SELECT formation, picks_json, hits FROM manager_picks WHERE player_id = ?1 AND match_id = ?2').bind(playerId, match.id).first();
          last = await env.FANS.prepare('SELECT formation, picks_json FROM manager_picks WHERE player_id = ?1 AND match_id != ?2 ORDER BY updated_at DESC LIMIT 1').bind(playerId, match.id).first();
        }
        if (fx && FINISHED.includes(fx.status)) lineup = await fetchLineup(env, url, football, fx, helpers);
        return json(200, {
          ok: true,
          match,
          mine: mine ? { formation: mine.formation, picks: JSON.parse(mine.picks_json || '[]'), hits: mine.hits } : null,
          last: last ? { formation: last.formation, picks: JSON.parse(last.picks_json || '[]') } : null,
          lineup,
          points: pointsConfig(play),
          sponsors: { name: play.managerSponsorName || '', logo: play.managerSponsorLogo || '' },
        });
      }
      if (request.method !== 'POST') return json(405, { ok: false });
      if (!(await rateLimit(env, request, 20))) return json(429, { ok: false, error: 'Please wait a moment and try again.' });
      const body = await readBody(request);
      if (!body || body.website) return json(body && body.website ? 200 : 400, { ok: !!(body && body.website) });
      const target = findFixture(football, line(body.match, 80)) || fx;
      if (!target) return json(400, { ok: false, error: 'No fixture to pick for.' });
      if (isFriendlyFixture(target, football.team, play, fixturesCms)) return json(409, { ok: false, error: 'Friendly: no points.' });
      if (locked(target)) return json(409, { ok: false, error: 'Team picks locked at kick-off.' });
      const formation = line(body.formation, 12) || '4-4-2';
      const picks = Array.isArray(body.picks) ? body.picks.map(n => line(n, 40)).filter(Boolean) : [];
      if (picks.length !== 11 || new Set(picks).size !== 11) return json(400, { ok: false, error: 'Pick 11 different players.' });
      const names = new Set((squad.players || []).map(p => p.name));
      if (picks.some(n => !names.has(n))) return json(400, { ok: false, error: 'Pick players from the current squad.' });
      const player = await ensurePlayer(env, request, squad.players);
      const mid = matchId(target, football.team);
      const now = new Date().toISOString();
      await env.FANS.prepare('INSERT INTO manager_picks (player_id, match_id, formation, picks_json, hits, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, NULL, ?5, ?5) ON CONFLICT(player_id, match_id) DO UPDATE SET formation = ?3, picks_json = ?4, hits = NULL, updated_at = ?5').bind(player.id, mid, formation, JSON.stringify(picks), now).run();
      await invalidateTableCache(env);
      try { await afterGamePlay(env, play, player.id, 'manager', { matchId: mid }); } catch (e) { console.error('loyalty after manager failed', String(e)); }
      return withCookie(json(200, { ok: true, match: publicMatch(target, football.team, play, fixturesCms), formation, picks, nickname: player.nickname }), player.id, url);
    }

    if (path === '/api/play/event') {
      if (request.method !== 'POST') return json(405, { ok: false });
      if (!(await rateLimit(env, request, 40))) return json(429, { ok: false, error: 'Please wait a moment and try again.' });
      const body = await readBody(request) || {};
      if (body.website) return json(200, { ok: true });
      const saved = await recordShareEvent(env, body.kind, body.game);
      const shareId = cookieId(request) || headerId(request);
      if (saved && shareId && (body.kind === 'share_card' || !body.kind)) {
        try { await recordShare(env, shareId); await afterGamePlay(env, play, shareId, 'share', {}); } catch (e) { console.error('share loyalty failed', String(e)); }
      }
      return json(saved ? 200 : 503, { ok: saved });
    }

    if (path === '/api/play/scorer' || path === '/api/play/fantasy' || path === '/api/play/bingo') {
      const cfg = extraConfig(play);
      const id = line(url.searchParams.get('match') || '', 80);
      let fx = id ? findFixture(football, id) : nextCompetitive(football, play, fixturesCms);
      if (fx && locked(fx) && !FINISHED.includes(fx.status)) await lockFantasySquads(env, matchId(fx, football.team), fx);
      const match = publicMatch(fx, football.team, play, fixturesCms);
      const playerId = cookieId(request) || headerId(request);
      const prices = (squad.players || []).filter(p => p && p.name && !p.noCard).map(p => ({ name: p.name, position: p.position || '', price: playerPrice(p, cfg) }));

      if (path === '/api/play/scorer') {
        if (request.method === 'GET') {
          const mine = playerId && match ? await env.FANS.prepare('SELECT player_name, points FROM scorer_picks WHERE player_id = ?1 AND match_id = ?2').bind(playerId, match.id).first() : null;
          return json(200, { ok: true, match, mine, players: prices.map(p => p.name), points: pointsConfig(play), sponsors: { name: play.scorerSponsorName || '', logo: play.scorerSponsorLogo || '' } });
        }
        if (request.method !== 'POST') return json(405, { ok: false });
        if (!(await rateLimit(env, request, 20))) return json(429, { ok: false, error: 'Please wait a moment and try again.' });
        const body = await readBody(request);
        if (!body || body.website) return json(body && body.website ? 200 : 400, { ok: !!(body && body.website) });
        const target = findFixture(football, line(body.match, 80)) || fx;
        if (!target) return json(400, { ok: false, error: 'No match to pick for.' });
        if (isFriendlyFixture(target, football.team, play, fixturesCms)) return json(409, { ok: false, error: 'Friendly: no points.' });
        if (locked(target)) return json(409, { ok: false, error: 'Picks locked at kick-off.' });
        const name = line(body.player, 60);
        if (!(squad.players || []).some(p => p && p.name === name && !p.noCard)) return json(400, { ok: false, error: 'Pick a player from the squad list.' });
        const player = await ensurePlayer(env, request, squad.players);
        const mid = matchId(target, football.team);
        const now = new Date().toISOString();
        await env.FANS.prepare('INSERT INTO scorer_picks (player_id, match_id, player_name, points, created_at, updated_at) VALUES (?1, ?2, ?3, NULL, ?4, ?4) ON CONFLICT(player_id, match_id) DO UPDATE SET player_name = ?3, points = NULL, updated_at = ?4').bind(player.id, mid, name, now).run();
        await invalidateTableCache(env);
        try { await afterGamePlay(env, play, player.id, 'scorer', { matchId: mid }); } catch (e) { console.error('loyalty after scorer failed', String(e)); }
        return withCookie(json(200, { ok: true, match: publicMatch(target, football.team, play, fixturesCms), player: name, nickname: player.nickname }), player.id, url);
      }

      if (path === '/api/play/bingo') {
        if (request.method === 'GET') {
          const mine = playerId && match ? await env.FANS.prepare('SELECT events_json, points FROM bingo_picks WHERE player_id = ?1 AND match_id = ?2').bind(playerId, match.id).first() : null;
          const facts = match && fx ? await loadFacts(env, url, football, fx, helpers, match.id) : null;
          const events = cfg.bingoEvents.filter(ev => bingoCanVerify(ev.check, facts));
          return json(200, { ok: true, match, mine: mine ? { events: JSON.parse(mine.events_json || '[]'), points: mine.points } : null, events, hiddenEvents: cfg.bingoEvents.filter(ev => !events.includes(ev)).map(ev => ev.label), points: pointsConfig(play), sponsors: { name: play.bingoSponsorName || '', logo: play.bingoSponsorLogo || '' } });
        }
        if (request.method !== 'POST') return json(405, { ok: false });
        if (!(await rateLimit(env, request, 20))) return json(429, { ok: false, error: 'Please wait a moment and try again.' });
        const body = await readBody(request);
        if (!body || body.website) return json(body && body.website ? 200 : 400, { ok: !!(body && body.website) });
        const target = findFixture(football, line(body.match, 80)) || fx;
        if (!target) return json(400, { ok: false, error: 'No match to pick for.' });
        if (isFriendlyFixture(target, football.team, play, fixturesCms)) return json(409, { ok: false, error: 'Friendly: no points.' });
        if (locked(target)) return json(409, { ok: false, error: 'Picks locked at kick-off.' });
        const events = Array.isArray(body.events) ? body.events.map(x => line(x, 40)).filter(Boolean) : [];
        const allowedFacts = target ? await loadFacts(env, url, football, target, helpers, matchId(target, football.team)) : null;
        const allowed = new Set(cfg.bingoEvents.filter(e => bingoCanVerify(e.check, allowedFacts)).map(e => e.id));
        if (events.length !== 3 || new Set(events).size !== 3 || events.some(id => !allowed.has(id))) return json(400, { ok: false, error: 'Pick 3 different events from the list.' });
        const player = await ensurePlayer(env, request, squad.players);
        const mid = matchId(target, football.team);
        const now = new Date().toISOString();
        await env.FANS.prepare('INSERT INTO bingo_picks (player_id, match_id, events_json, points, created_at, updated_at) VALUES (?1, ?2, ?3, NULL, ?4, ?4) ON CONFLICT(player_id, match_id) DO UPDATE SET events_json = ?3, points = NULL, updated_at = ?4').bind(player.id, mid, JSON.stringify(events), now).run();
        await invalidateTableCache(env);
        try { await afterGamePlay(env, play, player.id, 'bingo', { matchId: mid }); } catch (e) { console.error('loyalty after bingo failed', String(e)); }
        return withCookie(json(200, { ok: true, match: publicMatch(target, football.team, play, fixturesCms), events, nickname: player.nickname }), player.id, url);
      }

      if (request.method === 'GET') {
        const squadRow = playerId ? await env.FANS.prepare('SELECT players_json, captain FROM fantasy_squads WHERE player_id = ?1').bind(playerId).first() : null;
        const lockRow = playerId && match ? await env.FANS.prepare('SELECT players_json, captain, points FROM fantasy_locks WHERE player_id = ?1 AND match_id = ?2').bind(playerId, match.id).first() : null;
        const used = playerId && match ? Number((await env.FANS.prepare('SELECT COUNT(*) AS n FROM fantasy_transfers WHERE player_id = ?1 AND match_id = ?2').bind(playerId, match.id).first() || {}).n) || 0 : 0;
        const seasonPts = playerId ? Number((await env.FANS.prepare('SELECT SUM(COALESCE(points, 0)) AS n FROM fantasy_locks WHERE player_id = ?1 AND points IS NOT NULL').bind(playerId).first() || {}).n) || 0 : 0;
        return json(200, {
          ok: true, match, prices, budget: cfg.fantasyBudget, size: cfg.fantasySquadSize, freeTransfers: cfg.fantasyFreeTransfers, transfersUsed: used,
          mine: squadRow ? { players: JSON.parse(squadRow.players_json || '[]'), captain: squadRow.captain } : null,
          lockedSquad: lockRow ? { players: JSON.parse(lockRow.players_json || '[]'), captain: lockRow.captain, points: lockRow.points } : null,
          seasonPoints: seasonPts, points: pointsConfig(play),
          sponsors: { name: play.fantasySponsorName || '', logo: play.fantasySponsorLogo || '' },
        });
      }
      if (request.method !== 'POST') return json(405, { ok: false });
      if (!(await rateLimit(env, request, 20))) return json(429, { ok: false, error: 'Please wait a moment and try again.' });
      const body = await readBody(request);
      if (!body || body.website) return json(body && body.website ? 200 : 400, { ok: !!(body && body.website) });
      if (!fx) return json(400, { ok: false, error: 'No fixture to lock against.' });
      if (locked(fx)) return json(409, { ok: false, error: 'Fantasy changes locked at kick-off.' });
      const names = Array.isArray(body.players) ? body.players.map(n => line(n, 40)).filter(Boolean) : [];
      const captain = line(body.captain, 40);
      if (names.length !== cfg.fantasySquadSize || new Set(names).size !== names.length) return json(400, { ok: false, error: 'Pick 5 different players.' });
      if (!names.includes(captain)) return json(400, { ok: false, error: 'Pick a captain from your 5.' });
      const byName = new Map(prices.map(p => [p.name, p]));
      if (names.some(n => !byName.has(n))) return json(400, { ok: false, error: 'Pick players from the current squad.' });
      const cost = names.reduce((s, n) => s + byName.get(n).price, 0);
      if (cost > cfg.fantasyBudget) return json(400, { ok: false, error: 'That squad is over the budget.' });
      const player = await ensurePlayer(env, request, squad.players);
      const existing = await env.FANS.prepare('SELECT players_json FROM fantasy_squads WHERE player_id = ?1').bind(player.id).first();
      const mid = matchId(fx, football.team);
      if (existing) {
        const prev = JSON.parse(existing.players_json || '[]');
        const outgoing = prev.filter(n => !names.includes(n));
        const incoming = names.filter(n => !prev.includes(n));
        if (outgoing.length !== incoming.length) return json(400, { ok: false, error: 'Transfers must swap players in and out.' });
        const used = Number((await env.FANS.prepare('SELECT COUNT(*) AS n FROM fantasy_transfers WHERE player_id = ?1 AND match_id = ?2').bind(player.id, mid).first() || {}).n) || 0;
        if (outgoing.length && used + outgoing.length > cfg.fantasyFreeTransfers) return json(409, { ok: false, error: 'No free transfers left before this kick-off.' });
        const now = new Date().toISOString();
        for (let i = 0; i < outgoing.length; i++) {
          await env.FANS.prepare('INSERT INTO fantasy_transfers (player_id, match_id, out_name, in_name, created_at) VALUES (?1, ?2, ?3, ?4, ?5)').bind(player.id, mid, outgoing[i], incoming[i], now).run();
        }
      }
      await env.FANS.prepare('INSERT INTO fantasy_squads (player_id, players_json, captain, updated_at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(player_id) DO UPDATE SET players_json = ?2, captain = ?3, updated_at = ?4').bind(player.id, JSON.stringify(names), captain, new Date().toISOString()).run();
      await invalidateTableCache(env);
      try { await afterGamePlay(env, play, player.id, 'fantasy', { matchId: mid }); } catch (e) { console.error('loyalty after fantasy failed', String(e)); }
      return withCookie(json(200, { ok: true, match: publicMatch(fx, football.team, play, fixturesCms), players: names, captain, nickname: player.nickname }), player.id, url);
    }

    if (path === '/api/play/refresh') {
      if (request.method !== 'POST') return json(405, { ok: false });
      const key = request.headers.get('X-Stats-Key') || '';
      if (!env.STATS_KEY || key !== env.STATS_KEY) return json(401, { ok: false, error: 'Authentication required' });
      const result = await refreshPlayMatchData(env, helpers);
      let snapshotsRebuilt = false;
      let snapshotsError = null;
      try {
        await backfillMissingWallets(env, play);
        await rescorePlay(env, url, football, helpers);
        snapshotsRebuilt = true;
      } catch (e) {
        snapshotsError = String(e && e.message || e);
        console.error('play rescore after refresh failed', snapshotsError);
      }
      const fixtureRetry = (result.fixtures || []).map(f => f.retryAfter).filter(t => t && Date.parse(t) > Date.now()).sort().pop() || null;
      const retryAt = [result.retryAfter, result.backoffUntil, fixtureRetry].filter(t => t && Date.parse(t) > Date.now()).sort().pop() || null;
      if (retryAt) result.retryAfter = retryAt;
      result.retryAdvice = retryAt
        ? 'Retry-After is the later of backoffUntil and each fixture retryAfter. backoffUntil is the API-Football pause. A fixture retryAfter can be later because that fixture is not checked again until its own pause ends.'
        : 'No API-Football retry is needed.';
      result.snapshotsRebuilt = snapshotsRebuilt;
      if (snapshotsError) result.snapshotsError = snapshotsError;
      const status = !snapshotsRebuilt ? 503 : result.ok ? 200 : result.rateLimited ? 429 : Array.isArray(result.fixtures) ? 503 : 409;
      if (!snapshotsRebuilt) result.ok = false;
      const response = json(status, result);
      if (result.retryAfter) {
        const seconds = Math.ceil((Date.parse(result.retryAfter) - Date.now()) / 1000);
        if (seconds > 0) response.headers.set('Retry-After', String(seconds));
      }
      return response;
    }

    if (path === '/api/play/tables') {
      if (request.method !== 'GET') return json(405, { ok: false });
      const started = Date.now();
      const scope = url.searchParams.get('scope') === 'season' ? 'season' : 'month';
      const month = url.searchParams.get('month') || londonDate().slice(0, 7);
      const game = url.searchParams.get('game') || 'shield';
      const youId = cookieId(request) || headerId(request);
      const edge = typeof caches !== 'undefined' && caches.default ? caches.default : null;
      let built = await loadTables(env, football, play, scope, month, friendlyMatchIds(football, play, fixturesCms));
      const cacheKey = new Request(`${url.origin}/api/play/tables-cache/${scope}/${month}/${game}/${built.updated_at || 'live'}`);
      if (edge) {
        try {
          const cached = await edge.match(cacheKey);
          if (cached) built = await cached.json();
          else await edge.put(cacheKey, new Response(JSON.stringify(built), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=60' } }));
        } catch (e) {}
      }
      const body = tablesResponse(built, game, youId, play);
      const ms = Date.now() - started;
      console.log(JSON.stringify({ playTiming: 'tables', ms, scope, game }));
      const response = json(200, { ...body, serverMs: ms });
      response.headers.set('Server-Timing', `tables;dur=${ms}`);
      response.headers.set('Cache-Control', youId ? 'private, max-age=15' : 'public, max-age=60');
      return response;
    }

    if (['/api/play/wallet', '/api/play/history', '/api/play/checkin', '/api/play/passport', '/api/play/rewards', '/api/play/poster', '/api/play/prizes'].includes(path)) {
      let body = {};
      if (request.method === 'POST') {
        body = await readBody(request) || {};
        if (body.website) return json(200, { ok: true });
        if (path === '/api/play/checkin' && body.age13 !== true) {
          if (!memoryLimit(request, 20)) return json(429, { ok: false, stored: false, error: 'Please wait a moment and try again.' });
          return json(403, { ok: false, stored: false, error: 'Matchday check-in is for fans aged 13 or over. Nothing was saved.' });
        }
        if (!(await rateLimit(env, request, path === '/api/play/checkin' ? 12 : 20))) return json(429, { ok: false, error: 'Please wait a moment and try again.' });
      }
      let player = null;
      const existingId = cookieId(request) || headerId(request);
      if (existingId) {
        const row = await env.FANS.prepare('SELECT player_id, nickname FROM play_players WHERE player_id = ?1').bind(existingId).first();
        if (row) player = { id: row.player_id, nickname: row.nickname };
      }
      if (!player && request.method === 'POST' && path !== '/api/play/checkin') player = await ensurePlayer(env, request, squad.players);
      if (!player && request.method === 'POST' && path === '/api/play/checkin' && body.age13 === true) player = await ensurePlayer(env, request, squad.players);
      const fans = await fansApi(request, env, url, {
        play, football, player, body, helpers,
        findFixture: (data, id) => findFixture(data, id),
        publicMatch: fx => publicMatch(fx, football.team, play, fixturesCms),
        isFriendly: fx => isFriendlyFixture(fx, football.team, play, fixturesCms),
        matchId: fx => matchId(fx, football.team),
      });
      if (fans) {
        if (player) return withCookie(fans, player.id, url);
        return fans;
      }
    }

    return json(404, { ok: false, error: 'Not found' });
  } catch (e) {
    console.error('play api failed', String(e));
    if (missingTable(e)) return unavailable();
    return json(502, { ok: false, error: 'Play It could not save that just now. Please try again.' });
  }
}

export async function rebuildPlaySnapshots(env, football, play, fixturesCms) {
  if (!env.FANS) return;
  await invalidateTableCache(env);
  const skip = friendlyMatchIds(football, play, fixturesCms);
  await Promise.all([
    buildTables(env, football, play, 'month', londonDate().slice(0, 7), skip),
    buildTables(env, football, play, 'season', '', skip),
  ]);
}

// Pages has no scheduled trigger, so a hub or tables visit rescores in the background, at most
// every 10 minutes across all visitors. It never calls API-Football.
const RESCORE_MINUTES = 10;
export async function autoRescore(env, url, helpers) {
  if (!env.FANS) return false;
  const now = Date.now();
  try {
    const claim = await env.FANS.prepare(
      'INSERT INTO play_api_lock (lock_id, locked_until) VALUES (?1, ?2) ON CONFLICT(lock_id) DO UPDATE SET locked_until = ?2 WHERE play_api_lock.locked_until < ?3'
    ).bind('play-rescore', new Date(now + RESCORE_MINUTES * 60000).toISOString(), new Date(now).toISOString()).run();
    if (!claim.meta || !claim.meta.changes) return false;
  } catch (e) {
    if (missingTable(e)) return false;
    throw e;
  }
  const [football, play, fixturesCms] = await Promise.all([
    helpers.football(env, url),
    helpers.readJson(env, url, '/content/play.json'),
    helpers.readJson(env, url, '/content/fixtures.json'),
  ]);
  if (!football || !play) return false;
  await rescorePlay(env, url, football, { ...helpers, play, fixturesCms: fixturesCms || { matches: [] }, url });
  return true;
}

export async function rescorePlay(env, url, football, helpers) {
  const play = helpers.play || {};
  const fixturesCms = helpers.fixturesCms || {};
  await scorePredictions(env, football, play, fixturesCms);
  await scoreManagers(env, url, football, helpers);
  for (const fx of football.fixtures || []) {
    const since = minutesSinceKick(fx);
    if (since >= 0 && since < 180 && !FINISHED.includes(fx.status)) await lockFantasySquads(env, matchId(fx, football.team), fx);
  }
  await scoreExtraGames(env, url, football, helpers, matchId, findFixture, f => isFriendlyFixture(f, football.team, play, fixturesCms));
  await rebuildPlaySnapshots(env, football, play, fixturesCms);
  try {
    await env.FANS.prepare('INSERT INTO play_score_runs (run_id, scored_at, source) VALUES (?1, ?2, ?3)').bind(crypto.randomUUID(), new Date().toISOString(), 'refresh').run();
  } catch (e) {
    if (!missingTable(e)) console.error('play score run log failed', String(e));
  }
}
