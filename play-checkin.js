// Matchday QR check-in at Milltown. One stamp per player per home league/cup game.
// Under-13s are turned away and nothing is stored for them.

const londonTime = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });

function londonNow(now) {
  return londonTime.format(now || new Date()).replace(' ', 'T');
}

function missingTable(err) {
  return /no such table|D1_ERROR/i.test(String(err && err.message || err));
}

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

function randomToken() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
}

export function checkinConfig(play) {
  const p = play || {};
  const before = Number(p.checkinWindowBeforeMinutes);
  const after = Number(p.checkinWindowAfterMinutes);
  const points = Number(p.checkinPoints);
  return {
    before: Number.isFinite(before) ? Math.max(15, Math.min(240, Math.round(before))) : 90,
    after: Number.isFinite(after) ? Math.max(15, Math.min(300, Math.round(after))) : 120,
    points: Number.isFinite(points) ? Math.max(0, Math.min(10, Math.round(points))) : 2,
    matches: Array.isArray(p.checkinMatches) ? p.checkinMatches : [],
    tokenMinutes: (() => {
      const n = Number(p.checkinTokenMinutes);
      return Number.isFinite(n) ? Math.max(5, Math.min(60, Math.round(n))) : 20;
    })(),
  };
}

function addMinutes(minutes, now) {
  return new Date((now || new Date()).getTime() + minutes * 60000).toISOString();
}

export function tokenExpired(row, now) {
  if (!row || !row.expires_at) return true;
  return Date.parse(row.expires_at) <= (now || new Date()).getTime();
}

export function minutesFromKick(fx, now) {
  const stamp = `${fx.date}T${fx.time || '15:00'}`;
  return (Date.parse(londonNow(now) + 'Z') - Date.parse(stamp + 'Z')) / 60000;
}

export function inCheckinWindow(fx, cfg, now) {
  const mins = minutesFromKick(fx, now);
  return mins >= -cfg.before && mins <= cfg.after;
}

export function cmsMatch(cfg, matchId, fx) {
  return (cfg.matches || []).find(m => m && (m.matchId === matchId || (fx && m.date === fx.date && (!m.opponent || String(fx.home.name + ' ' + fx.away.name).toLowerCase().includes(String(m.opponent).toLowerCase())))));
}

export async function ensureCheckinCode(env, matchId, nonce, opts) {
  const want = String(nonce || '1');
  const ttl = (opts && opts.tokenMinutes) || 20;
  const nowDate = (opts && opts.now) || new Date();
  const force = !!(opts && opts.refresh);
  let row = null;
  try {
    row = await env.FANS.prepare('SELECT match_id, token, token_hash, token_hint, rotate_nonce, rotated_at, expires_at FROM checkin_codes WHERE match_id = ?1').bind(matchId).first();
  } catch (e) {
    if (missingTable(e)) return null;
    throw e;
  }
  if (!force && row && row.rotate_nonce === want && !tokenExpired(row, nowDate)) return { ...row, created: false };
  const token = randomToken();
  const now = nowDate.toISOString();
  const expires = addMinutes(ttl, nowDate);
  await env.FANS.prepare(
    `INSERT INTO checkin_codes (match_id, token, token_hash, token_hint, rotate_nonce, rotated_at, expires_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
     ON CONFLICT(match_id) DO UPDATE SET token = ?2, token_hash = ?3, token_hint = ?4, rotate_nonce = ?5, rotated_at = ?6, expires_at = ?7`
  ).bind(matchId, token, await sha256(token), token.slice(0, 4), want, now, expires).run();
  return { match_id: matchId, token, token_hint: token.slice(0, 4), rotate_nonce: want, rotated_at: now, expires_at: expires, created: true };
}

export async function rotateCheckinCode(env, matchId, nonce, opts) {
  return ensureCheckinCode(env, matchId, nonce || String(Date.now()), { ...(opts || {}), refresh: true });
}

export async function codeMatches(env, matchId, token, now) {
  const row = await env.FANS.prepare('SELECT token_hash, expires_at FROM checkin_codes WHERE match_id = ?1').bind(matchId).first();
  if (!row || tokenExpired(row, now)) return false;
  return row.token_hash === await sha256(String(token || ''));
}

export async function stampCheckin(env, opts) {
  const { playerId, matchId, token, age13, fixture, teamId, play, friendly, now } = opts;
  if (age13 !== true) return { ok: false, status: 403, stored: false, error: 'Matchday check-in is for fans aged 13 or over. Nothing was saved.' };
  if (!fixture || fixture.home.id !== teamId) return { ok: false, status: 400, stored: false, error: 'Check-in is only for home games at Milltown.' };
  if (friendly) return { ok: false, status: 400, stored: false, error: 'Friendlies do not get a matchday stamp.' };
  const cfg = checkinConfig(play);
  const cms = cmsMatch(cfg, matchId, fixture);
  if (cms && cms.enabled === false) return { ok: false, status: 409, stored: false, error: 'Check-in is not open for this match.' };
  if (!inCheckinWindow(fixture, cfg, now)) return { ok: false, status: 409, stored: false, error: 'This check-in code is only valid around kick-off.' };
  if (!(await codeMatches(env, matchId, token, now))) return { ok: false, status: 403, stored: false, error: 'That check-in code is not valid. Ask staff to refresh the matchday poster.' };
  const existing = await env.FANS.prepare('SELECT stamped_at FROM checkin_stamps WHERE player_id = ?1 AND match_id = ?2').bind(playerId, matchId).first();
  if (existing) return { ok: true, already: true, stored: true, stampedAt: existing.stamped_at, points: 0 };
  await env.FANS.prepare('INSERT INTO checkin_stamps (player_id, match_id, stamped_at) VALUES (?1, ?2, ?3)').bind(playerId, matchId, new Date().toISOString()).run();
  return { ok: true, already: false, stored: true, points: cfg.points };
}

export async function passport(env, playerId) {
  try {
    const rows = (await env.FANS.prepare('SELECT match_id, stamped_at FROM checkin_stamps WHERE player_id = ?1 ORDER BY stamped_at DESC').bind(playerId).all()).results || [];
    return rows;
  } catch (e) {
    if (missingTable(e)) return [];
    throw e;
  }
}
