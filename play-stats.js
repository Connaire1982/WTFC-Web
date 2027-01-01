// Private Play It sponsor stats. Aggregates only. No cookies, IP addresses or player ids on this page.

import { matchDataWarnings, playRefreshStatus } from './play-extra.js';
import { listOutbox } from './play-mail.js';
import { sponsorReport } from './play-sponsor.js';

const londonDate = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

function ddmmyyyy(iso) {
  const [y, m, d] = String(iso || '').slice(0, 10).split('-');
  return d && m && y ? `${d}-${m}-${y}` : '';
}
function ukStamp(value) {
  if (!value || !Number.isFinite(Date.parse(value))) return '';
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(value));
  const get = type => (parts.find(p => p.type === type) || {}).value || '';
  return `${get('day')}-${get('month')}-${get('year')} ${get('hour')}:${get('minute')}`;
}
function addDays(iso, n) {
  const d = new Date(iso + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function missingTable(err) {
  return /no such table|D1_ERROR/i.test(String(err && err.message || err));
}
function html(status, body, extra) {
  return new Response(body, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', ...(extra || {}) } });
}
function csv(body) {
  return new Response(body, { status: 200, headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Content-Disposition': 'attachment; filename="play-it-sponsor-stats.csv"' } });
}
function notFound() {
  return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } });
}
function unauthorized() {
  return new Response('Authentication required', { status: 401, headers: { 'WWW-Authenticate': 'Basic realm="Play It stats"', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } });
}

export function statsKeyOk(request, env) {
  const want = String(env.STATS_KEY || '');
  if (!want) return false;
  const header = request.headers.get('X-Stats-Key') || '';
  if (header && header === want) return true;
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Basic ')) return false;
  try {
    const decoded = atob(auth.slice(6));
    const pass = decoded.includes(':') ? decoded.slice(decoded.indexOf(':') + 1) : decoded;
    return pass === want;
  } catch (e) {
    return false;
  }
}

export async function recordPageView(env, path) {
  if (!env.FANS || !path.startsWith('/play') || path === '/play/stats') return;
  const day = londonDate();
  try {
    await env.FANS.prepare('INSERT INTO play_page_views (view_date, path, views) VALUES (?1, ?2, 1) ON CONFLICT(view_date, path) DO UPDATE SET views = views + 1').bind(day, path).run();
  } catch (e) {
    if (!missingTable(e)) console.error('play page view failed', String(e));
  }
}

export async function recordShareEvent(env, kind, game) {
  if (!env.FANS) return false;
  const day = londonDate();
  const safeKind = kind === 'share_click' ? 'share_click' : 'share_card';
  const safeGame = ['puzzle', 'predictor', 'manager', 'scorer', 'fantasy', 'bingo', 'shield', 'play'].includes(game) ? game : 'play';
  try {
    await env.FANS.prepare('INSERT INTO play_share_events (event_date, kind, game, events) VALUES (?1, ?2, ?3, 1) ON CONFLICT(event_date, kind, game) DO UPDATE SET events = events + 1').bind(day, safeKind, safeGame).run();
    return true;
  } catch (e) {
    if (!missingTable(e)) console.error('play share event failed', String(e));
    return false;
  }
}

async function first(env, sql, ...binds) {
  const row = await env.FANS.prepare(sql).bind(...binds).first();
  return row || {};
}
async function all(env, sql, ...binds) {
  return (await env.FANS.prepare(sql).bind(...binds).all()).results || [];
}

async function gather(env) {
  const today = londonDate();
  const dayAgo = today;
  const weekAgo = addDays(today, -6);
  const monthAgo = addDays(today, -29);
  const seasonStart = '2026-07-01';

  const activitySql = `
    SELECT player_id, day FROM (
      SELECT player_id, puzzle_date AS day FROM puzzle_results
      UNION ALL
      SELECT player_id, substr(created_at, 1, 10) FROM predictions
      UNION ALL
      SELECT player_id, substr(created_at, 1, 10) FROM motm_votes
      UNION ALL
      SELECT player_id, substr(created_at, 1, 10) FROM manager_picks
    )`;

  const unique = async (from) => Number((await first(env, `SELECT COUNT(DISTINCT player_id) AS n FROM (${activitySql}) WHERE day >= ?1 AND day <= ?2`, from, today)).n) || 0;
  const newPlayers = async (from) => Number((await first(env, 'SELECT COUNT(*) AS n FROM play_players WHERE substr(created_at, 1, 10) >= ?1 AND substr(created_at, 1, 10) <= ?2', from, today)).n) || 0;
  const returning = async (from) => {
    const active = await unique(from);
    const fresh = await newPlayers(from);
    return Math.max(0, active - fresh);
  };

  const puzzles = Number((await first(env, 'SELECT COUNT(*) AS n FROM puzzle_results')).n) || 0;
  const predictions = Number((await first(env, 'SELECT COUNT(*) AS n FROM predictions')).n) || 0;
  const motm = Number((await first(env, 'SELECT COUNT(*) AS n FROM motm_votes')).n) || 0;
  const managers = Number((await first(env, 'SELECT COUNT(*) AS n FROM manager_picks')).n) || 0;
  const avgStreak = Number((await first(env, 'SELECT AVG(streak) AS n FROM puzzle_results')).n) || 0;
  const players = Number((await first(env, 'SELECT COUNT(*) AS n FROM play_players')).n) || 0;

  let views = 0, cards = 0, clicks = 0, views30 = [];
  try {
    views = Number((await first(env, 'SELECT SUM(views) AS n FROM play_page_views')).n) || 0;
    cards = Number((await first(env, "SELECT SUM(events) AS n FROM play_share_events WHERE kind = 'share_card'")).n) || 0;
    clicks = Number((await first(env, "SELECT SUM(events) AS n FROM play_share_events WHERE kind = 'share_click'")).n) || 0;
    views30 = await all(env, 'SELECT view_date AS day, SUM(views) AS n FROM play_page_views WHERE view_date >= ?1 GROUP BY view_date ORDER BY view_date', monthAgo);
  } catch (e) {
    if (!missingTable(e)) throw e;
  }

  const active30 = await all(env, `SELECT day, COUNT(DISTINCT player_id) AS n FROM (${activitySql}) WHERE day >= ?1 AND day <= ?2 GROUP BY day ORDER BY day`, monthAgo, today);
  const days = [];
  for (let i = 29; i >= 0; i--) {
    const day = addDays(today, -i);
    const a = active30.find(r => r.day === day);
    const v = views30.find(r => r.day === day);
    days.push({ day, active: Number(a && a.n) || 0, views: Number(v && v.n) || 0 });
  }

  return {
    today,
    todayLabel: ddmmyyyy(today),
    seasonStart,
    seasonEnd: '2027-06-30',
    players,
    uniqueDay: await unique(dayAgo),
    uniqueWeek: await unique(weekAgo),
    uniqueMonth: await unique(monthAgo),
    uniqueSeason: await unique(seasonStart),
    newMonth: await newPlayers(monthAgo),
    returningMonth: await returning(monthAgo),
    puzzles, predictions, motm, managers,
    avgStreak: Math.round(avgStreak * 10) / 10,
    views, cards, clicks,
    days,
    outbox: await listOutbox(env, 25),
    sponsors: await sponsorReport(env),
  };
}

function refreshHtml(refresh) {
  if (!refresh) return '';
  if (refresh.unavailable) return '<h2>API-Football refresh</h2><p class="note">Refresh status is unavailable.</p>';
  const labels = {
    updated: 'Updated', empty: 'No data returned', rate_limited: 'Rate limited',
    budget_exhausted: 'Daily budget used up', error: 'Failed', unavailable: 'Unavailable',
  };
  const time = value => {
    if (!value || !Number.isFinite(Date.parse(value))) return '';
    return new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(value)).replace(',', '') + ' UK time';
  };
  const fixtures = refresh.fixtures || [];
  const limited = fixtures.some(f => f.status === 'rate_limited');
  const failed = fixtures.some(f => ['rate_limited', 'budget_exhausted', 'error', 'unavailable'].includes(f.status));
  const summary = limited ? 'API-Football rate limited the last refresh. Some match data could not be loaded.'
    : failed ? 'Some match data could not be refreshed from API-Football.'
    : fixtures.length ? 'The latest API-Football refreshes completed successfully.'
    : 'No recent API-Football refresh has been recorded.';
  const rows = fixtures.map(f => {
    const opponent = String(f.id).slice(11).replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
    return '<tr><td>' + esc(ddmmyyyy(f.id)) + '<br>' + esc(opponent) + '</td><td><strong>'
      + esc(labels[f.status] || f.status) + '</strong><br>' + esc(f.message)
      + (f.checkedAt ? '<br><span class="note">Checked ' + esc(time(f.checkedAt)) + '.</span>' : '')
      + (f.retryAfter ? '<br><span class="note">Can retry after ' + esc(time(f.retryAfter)) + '.</span>' : '')
      + '</td></tr>';
  }).join('');
  return '<section id="api-refresh"><h2>API-Football refresh</h2><p class="' + (failed ? 'refresh-warning' : 'note') + '">' + esc(summary) + '</p>'
    + (refresh.budget ? '<p class="note">Play It requests today: ' + esc(refresh.budget.used) + ' of ' + esc(refresh.budget.limit) + '.'
      + (refresh.budget.backoffUntil ? ' API-Football requests are paused until ' + esc(time(refresh.budget.backoffUntil)) + '.' : '') + '</p>' : '')
    + (rows ? '<table><thead><tr><th>Fixture</th><th>Refresh result</th></tr></thead><tbody>' + rows + '</tbody></table>' : '')
    + '</section>';
}

function page(stats) {
  const warnings = (stats.warnings || []).map(w => `<tr><td>${esc(ddmmyyyy(w.date))}</td><td>${esc(w.opponent)}</td><td>${esc(w.issue)}</td></tr>`).join('');
  const max = Math.max(1, ...stats.days.map(d => Math.max(d.active, d.views)));
  const bars = stats.days.map(d => {
    const h1 = Math.round((d.active / max) * 80);
    const h2 = Math.round((d.views / max) * 80);
    return `<div class="bar" title="${esc(ddmmyyyy(d.day))}: ${d.active} players, ${d.views} views"><i style="height:${h1}px"></i><b style="height:${h2}px"></b></div>`;
  }).join('');
  return `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Play It sponsor stats | Warrenpoint Town FC</title>
<link rel="icon" href="/favicon.ico" sizes="any">
<link href="https://fonts.googleapis.com/css2?family=Bebas+Neue&family=Figtree:wght@400;600;700&display=swap" rel="stylesheet">
<style>
:root{color-scheme:dark;--navy:#000D52;--deep:#000a3f;--sky:#3DC2FF;--gold:#FFDB7D;--soft:#b3bfe6}
*{box-sizing:border-box}body{margin:0;background:var(--deep);color:#fff;font:17px/1.5 Figtree,system-ui,sans-serif}
main{max-width:980px;margin:auto;padding:24px 16px 60px}h1,h2{font-family:"Bebas Neue",Impact,sans-serif;font-weight:400;margin:0}
h1{font-size:clamp(40px,7vw,64px)}h2{font-size:30px;margin:22px 0 8px}
.lead,.note{color:var(--soft)}a{color:var(--sky)}
.refresh-warning{margin:0 0 10px;padding:12px;border-radius:12px;background:var(--navy);color:var(--gold);border:1px solid var(--gold)}
#api-refresh td{vertical-align:top;overflow-wrap:anywhere;font-size:15px}#api-refresh td:first-child{width:30%}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}
.tile{background:var(--navy);border-radius:16px;padding:14px}.tile b{display:block;font:400 36px/1 "Bebas Neue",sans-serif;color:var(--gold)}
.chart{display:flex;align-items:flex-end;gap:3px;height:100px;background:var(--navy);border-radius:16px;padding:10px}
.bar{flex:1;display:flex;align-items:flex-end;gap:1px;height:80px}.bar i,.bar b{display:block;width:50%;background:var(--sky);border-radius:2px 2px 0 0}.bar b{background:var(--gold)}
table{width:100%;border-collapse:collapse}th,td{padding:8px 6px;border-bottom:1px solid #ffffff1f;text-align:left}th{color:var(--gold)}
.btn{display:inline-flex;align-items:center;min-height:46px;padding:0 18px;border-radius:999px;background:var(--sky);color:var(--deep);text-decoration:none;font-weight:700}
.outbox{display:grid;gap:12px}
.outbox article{background:var(--navy);border-radius:14px;padding:12px;overflow-wrap:anywhere}
.outbox a{display:inline-block;margin:4px 8px 0 0}
</style>
</head>
<body>
<main>
 <p><a href="/play">Play It</a></p>
 <h1>Play It sponsor stats</h1>
 <p class="lead">Private summary for a Play It sponsorship pitch, including a future 2027/28 season. Updated ${esc(stats.todayLabel)}. Games are free. These figures are for reach and engagement only.</p>
 ${refreshHtml(stats.refresh)}
 <h2>Match data warnings</h2>
 <p class="note">Finished fixtures with missing or incomplete CMS match data. Play It scoring uses the CMS as the main source for scorers, assists, cards and line-ups.</p>
 ${warnings ? `<table><thead><tr><th>Date</th><th>Opponent</th><th>Warning</th></tr></thead><tbody>${warnings}</tbody></table>` : '<p class="note">No finished fixtures are missing match data.</p>'}
 <p><a class="btn" href="/play/stats?format=csv">Download CSV</a></p>
 <h2>Headline numbers</h2>
 <div class="grid">
  <div class="tile"><b>${stats.uniqueSeason}</b>Season active players</div>
  <div class="tile"><b>${stats.uniqueMonth}</b>Active in last 30 days</div>
  <div class="tile"><b>${stats.uniqueWeek}</b>Active in last 7 days</div>
  <div class="tile"><b>${stats.uniqueDay}</b>Active today</div>
  <div class="tile"><b>${stats.views}</b>Play It page views</div>
  <div class="tile"><b>${stats.cards + stats.clicks}</b>Share cards and share clicks</div>
 </div>
 <h2>Last 30 days</h2>
 <p class="note">Sky bars: unique active players. Gold bars: Play It page views.</p>
 <div class="chart">${bars}</div>
 <h2>Players</h2>
 <table><tbody>
  <tr><th>Anonymous players on record</th><td>${stats.players}</td></tr>
  <tr><th>New players in last 30 days</th><td>${stats.newMonth}</td></tr>
  <tr><th>Returning players in last 30 days</th><td>${stats.returningMonth}</td></tr>
  <tr><th>Average puzzle streak</th><td>${stats.avgStreak}</td></tr>
 </tbody></table>
 <h2>Entries per game</h2>
 <table><thead><tr><th>Game</th><th>Entries</th></tr></thead><tbody>
  <tr><td>Daily puzzle</td><td>${stats.puzzles}</td></tr>
  <tr><td>Predictor</td><td>${stats.predictions}</td></tr>
  <tr><td>Man of the Match</td><td>${stats.motm}</td></tr>
  <tr><td>Manager challenge</td><td>${stats.managers}</td></tr>
 </tbody></table>
 <h2>Sharing</h2>
 <table><tbody>
  <tr><th>Share-card generations</th><td>${stats.cards}</td></tr>
  <tr><th>Share clicks</th><td>${stats.clicks}</td></tr>
 </tbody></table>
 <h2>Sponsor challenges</h2>
 <p class="note">Totals only: plays, unique players and beat-the-sponsor rate. No nicknames, emails or player ids.</p>
 ${(stats.sponsors || []).length ? `<table><thead><tr><th>Challenge</th><th>Game</th><th>Plays</th><th>Unique players</th><th>Beat rate</th></tr></thead><tbody>${stats.sponsors.map(s => `<tr><td>${esc(s.challengeId)}</td><td>${esc(s.game)}</td><td>${s.plays}</td><td>${s.uniquePlayers}</td><td>${s.beatRate}%</td></tr>`).join('')}</tbody></table>` : '<p class="note">No sponsor challenge plays yet.</p>'}
 <p><a class="btn" href="/play/stats?format=sponsor">Download sponsor CSV</a></p>
 <h2>Dev email outbox</h2>
 <p class="note">Preview and local hosts store transactional emails here instead of sending them. Production sending stays off unless EMAIL_SENDING_ENABLED is set.</p>
 ${(stats.outbox || []).length ? `<div class="outbox">${stats.outbox.map(m => {
    const links = [...String(m.text_body || '').matchAll(/https?:\/\/[^\s]+/g)].map(x => x[0]);
    return `<article><p><strong>${esc(m.subject)}</strong></p><p class="note">${esc(ukStamp(m.created_at))} · ${esc(m.recipient)} · ${esc(m.kind)}</p>${links.map(href => `<a href="${esc(href)}">${esc(href.includes('/play/unsubscribe') ? 'Unsubscribe link' : href.includes('/play/confirm') ? 'Confirm link' : 'Email link')}</a>`).join('')}</article>`;
  }).join('')}</div>` : '<p class="note">The outbox is empty.</p>'}
 <h2>How the numbers are counted</h2>
 <p class="note">Active players are counted by anonymous player id from puzzle results, predictions, Man of the Match votes and manager XIs. New players are ids first stored in the last 30 days. Returning players are active ids that were already on record. Page views are daily totals for /play pages, with no IP address, cookie or player id stored. Share cards and share clicks are daily totals only. Sponsor challenge figures are totals only.</p>
</main>
</body>
</html>`;
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function toCsv(stats) {
  const lines = [
    'metric,value',
    `updated,${stats.today}`,
    `season_active_players,${stats.uniqueSeason}`,
    `active_30_days,${stats.uniqueMonth}`,
    `active_7_days,${stats.uniqueWeek}`,
    `active_today,${stats.uniqueDay}`,
    `new_players_30_days,${stats.newMonth}`,
    `returning_players_30_days,${stats.returningMonth}`,
    `players_on_record,${stats.players}`,
    `puzzle_entries,${stats.puzzles}`,
    `predictor_entries,${stats.predictions}`,
    `motm_votes,${stats.motm}`,
    `manager_xis,${stats.managers}`,
    `average_streak,${stats.avgStreak}`,
    `page_views,${stats.views}`,
    `share_cards,${stats.cards}`,
    `share_clicks,${stats.clicks}`,
    '',
    'day,active_players,page_views',
    ...stats.days.map(d => `${d.day},${d.active},${d.views}`),
  ];
  return lines.join('\n') + '\n';
}

export async function playStats(request, env, url) {
  if (!env.STATS_KEY) return notFound();
  if (!statsKeyOk(request, env)) return unauthorized();
  if (!env.FANS) return html(503, '<!DOCTYPE html><html lang="en-GB"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>Play It stats</title></head><body><p>Play It storage is not ready yet.</p></body></html>');
  try {
    await env.FANS.prepare('SELECT 1 FROM play_players LIMIT 1').first();
    const stats = await gather(env);
    try {
      const football = env.ASSETS ? await env.ASSETS.fetch(new Request(url.origin + '/data/football.json')).then(r => r.ok ? r.json() : null) : null;
      stats.warnings = football ? await matchDataWarnings(env, url, football, {
        readJson: async (_env, _url, path) => {
          const r = await env.ASSETS.fetch(new Request(url.origin + path));
          return r.ok ? r.json() : null;
        },
      }) : [];
    } catch (e) {
      stats.warnings = [];
      console.error('match data warnings failed', String(e));
    }
    try {
      stats.refresh = await playRefreshStatus(env);
    } catch (e) {
      stats.refresh = { unavailable: true };
      console.error('refresh status read failed', String(e));
    }
    if (url.searchParams.get('format') === 'csv') return csv(toCsv(stats));
    if (url.searchParams.get('format') === 'sponsor') {
      const rows = ['challenge_id,game,plays,unique_players,beat_rate', ...(stats.sponsors || []).map(s => `${s.challengeId},${s.game},${s.plays},${s.uniquePlayers},${s.beatRate}`)];
      return csv(rows.join('\n') + '\n');
    }
    return html(200, page(stats));
  } catch (e) {
    console.error('play stats failed', String(e));
    return html(503, '<!DOCTYPE html><html lang="en-GB"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>Play It stats</title></head><body><p>Play It stats need the latest storage update. Games still work.</p></body></html>');
  }
}
