// Play It league tables: per-game boards and the combined Supporters' Shield.
// Points are calculated on the server from puzzle_results, predictions, manager_picks,
// scorer_picks, fantasy_locks and bingo_picks.
// Manager challenge is the scored XI game. /play/xi redirects there.

import { extraConfig } from './play-extra.js';

const londonTime = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' });
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const CACHE_MS = 30000;
const BOARD_LIMIT = 50;

const DEFAULTS = {
  puzzleSolvePoints: 1,
  puzzleGuessPenalty: 0,
  puzzleMinSolvePoints: 1,
  puzzleStreakEvery: 7,
  puzzleStreakBonus: 1,
  predictorExactPoints: 5,
  predictorResultPoints: 3,
  managerPointsPerHit: 1,
  shieldPuzzleScale: 1,
  shieldPredictorScale: 2,
  shieldManagerScale: 1,
  shieldScorerScale: 2,
  shieldFantasyScale: 1,
  shieldBingoScale: 1,
};

function num(v, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}
function int(v, fallback, min, max) {
  const n = Math.round(num(v, fallback));
  return Math.min(max, Math.max(min, n));
}

export function pointsConfig(play) {
  const p = play || {};
  return {
    puzzleSolvePoints: int(p.puzzleSolvePoints, DEFAULTS.puzzleSolvePoints, 0, 20),
    puzzleGuessPenalty: int(p.puzzleGuessPenalty, DEFAULTS.puzzleGuessPenalty, 0, 10),
    puzzleMinSolvePoints: int(p.puzzleMinSolvePoints, DEFAULTS.puzzleMinSolvePoints, 0, 20),
    puzzleStreakEvery: int(p.puzzleStreakEvery, DEFAULTS.puzzleStreakEvery, 1, 31),
    puzzleStreakBonus: int(p.puzzleStreakBonus, DEFAULTS.puzzleStreakBonus, 0, 10),
    predictorExactPoints: int(p.predictorExactPoints, DEFAULTS.predictorExactPoints, 0, 20),
    predictorResultPoints: int(p.predictorResultPoints, DEFAULTS.predictorResultPoints, 0, 20),
    managerPointsPerHit: int(p.managerPointsPerHit, DEFAULTS.managerPointsPerHit, 0, 5),
    shieldPuzzleScale: int(p.shieldPuzzleScale, DEFAULTS.shieldPuzzleScale, 0, 10),
    shieldPredictorScale: int(p.shieldPredictorScale, DEFAULTS.shieldPredictorScale, 0, 10),
    shieldManagerScale: int(p.shieldManagerScale, DEFAULTS.shieldManagerScale, 0, 10),
    ...extraConfig(p),
    seasonStart: /^\d{4}-\d{2}-\d{2}$/.test(p.seasonStart || '') ? p.seasonStart : '',
    seasonEnd: /^\d{4}-\d{2}-\d{2}$/.test(p.seasonEnd || '') ? p.seasonEnd : '',
  };
}

export function predictorPoints(predHome, predAway, gh, ga, cfg) {
  if (predHome === gh && predAway === ga) return cfg.predictorExactPoints;
  return Math.sign(predHome - predAway) === Math.sign(gh - ga) ? cfg.predictorResultPoints : 0;
}

function londonDate() {
  return londonTime.format(new Date());
}

function ddmmyyyy(iso) {
  const [y, m, d] = String(iso || '').slice(0, 10).split('-');
  return d && m && y ? `${d}-${m}-${y}` : '';
}

function monthWindow(month) {
  const key = /^\d{4}-\d{2}$/.test(month || '') ? month : londonDate().slice(0, 7);
  const [y, m] = key.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    key,
    start: `${key}-01`,
    end: `${key}-${String(last).padStart(2, '0')}`,
    label: `${MONTHS[m - 1]} ${y}`,
  };
}

function seasonWindow(football, cfg) {
  const season = Number(football && football.season) || Number(londonDate().slice(0, 4));
  const start = cfg.seasonStart || `${season}-07-01`;
  const end = cfg.seasonEnd || `${season + 1}-06-30`;
  return {
    key: String(season),
    start,
    end,
    label: `${start.slice(0, 4)}/${end.slice(2, 4)}`,
  };
}

function missingTable(err) {
  return /no such table|D1_ERROR/i.test(String(err && err.message || err));
}

function fingerprint(cfg, window) {
  return [window.start, window.end, cfg.puzzleSolvePoints, cfg.puzzleGuessPenalty, cfg.puzzleMinSolvePoints, cfg.puzzleStreakEvery, cfg.puzzleStreakBonus, cfg.predictorExactPoints, cfg.predictorResultPoints, cfg.managerPointsPerHit, cfg.scorerGoalPoints, cfg.scorerFirstBonus, cfg.fantasyAppear, cfg.bingoEventPoints, cfg.bingoAllBonus, cfg.shieldPuzzleScale, cfg.shieldPredictorScale, cfg.shieldManagerScale, cfg.shieldScorerScale, cfg.shieldFantasyScale, cfg.shieldBingoScale].join('|');
}

async function cacheGet(env, key) {
  try {
    const row = await env.FANS.prepare('SELECT payload, updated_at FROM play_table_cache WHERE cache_key = ?1').bind(key).first();
    if (!row) return null;
    if (Date.now() - Date.parse(row.updated_at) > CACHE_MS) return null;
    return JSON.parse(row.payload);
  } catch (e) {
    if (missingTable(e)) return null;
    throw e;
  }
}

async function cachePut(env, key, payload) {
  try {
    await env.FANS.prepare('INSERT INTO play_table_cache (cache_key, payload, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(cache_key) DO UPDATE SET payload = ?2, updated_at = ?3').bind(key, JSON.stringify(payload), new Date().toISOString()).run();
  } catch (e) {
    if (!missingTable(e)) console.error('play table cache write failed', String(e));
  }
}

export async function invalidateTableCache(env) {
  if (!env || !env.FANS) return;
  try {
    await env.FANS.prepare('DELETE FROM play_table_cache').run();
  } catch (e) {
    if (!missingTable(e)) console.error('play table cache clear failed', String(e));
  }
}

function sortRows(rows) {
  return rows.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.played !== a.played) return b.played - a.played;
    const nick = String(a.nickname || '').localeCompare(String(b.nickname || ''), 'en-GB', { sensitivity: 'base' });
    if (nick) return nick;
    return String(a.player_id).localeCompare(String(b.player_id));
  }).map((r, i) => ({ ...r, rank: i + 1 }));
}

function publicRow(r, youId, shield) {
  const row = { rank: r.rank, nickname: r.nickname, played: r.played, points: r.points, you: r.player_id === youId };
  if (shield) {
    row.puzzle = r.puzzle;
    row.predictor = r.predictor;
    row.manager = r.manager;
    row.scorer = r.scorer;
    row.fantasy = r.fantasy;
    row.bingo = r.bingo;
  }
  return row;
}

function present(rows, youId, shield) {
  const ranked = sortRows(rows);
  const board = ranked.slice(0, BOARD_LIMIT).map(r => publicRow(r, youId, shield));
  const mine = youId ? ranked.find(r => r.player_id === youId) : null;
  return { board, me: mine ? publicRow(mine, youId, shield) : null, total: ranked.length };
}

async function puzzleRows(env, cfg, window) {
  const rows = (await env.FANS.prepare(
    `SELECT r.player_id, pl.nickname,
            SUM(CASE WHEN r.solved = 1 THEN
              MAX(?1 - ((r.attempts - 1) * ?2), ?3)
              + CASE WHEN r.streak > 0 AND (r.streak % ?4) = 0 THEN ?5 ELSE 0 END
            ELSE 0 END) AS pts,
            COUNT(*) AS played
     FROM puzzle_results r
     JOIN play_players pl ON pl.player_id = r.player_id
     WHERE r.puzzle_date >= ?6 AND r.puzzle_date <= ?7
     GROUP BY r.player_id, pl.nickname`
  ).bind(cfg.puzzleSolvePoints, cfg.puzzleGuessPenalty, cfg.puzzleMinSolvePoints, cfg.puzzleStreakEvery, cfg.puzzleStreakBonus, window.start, window.end).all()).results || [];
  return rows.map(r => ({ player_id: r.player_id, nickname: r.nickname, points: Number(r.pts) || 0, played: Number(r.played) || 0 }));
}

function excludeSql(ids, startIndex) {
  if (!ids.length) return { sql: '', binds: [] };
  return { sql: ` AND match_id NOT IN (${ids.map((_, i) => `?${startIndex + i}`).join(',')})`, binds: ids };
}

async function predictorRows(env, window, skipIds) {
  const skip = excludeSql(skipIds || [], 3);
  const rows = (await env.FANS.prepare(
    `SELECT p.player_id, pl.nickname, SUM(COALESCE(p.points, 0)) AS pts, COUNT(*) AS played
     FROM predictions p
     JOIN play_players pl ON pl.player_id = p.player_id
     WHERE p.points IS NOT NULL
       AND p.match_id >= ?1 AND p.match_id <= ?2
       ${skip.sql.replaceAll('match_id', 'p.match_id')}
     GROUP BY p.player_id, pl.nickname`
  ).bind(window.start, window.end + '\uffff', ...skip.binds).all()).results || [];
  return rows.map(r => ({ player_id: r.player_id, nickname: r.nickname, points: Number(r.pts) || 0, played: Number(r.played) || 0 }));
}

async function managerRows(env, cfg, window, skipIds) {
  const skip = excludeSql(skipIds || [], 4);
  const rows = (await env.FANS.prepare(
    `SELECT m.player_id, pl.nickname, SUM(COALESCE(m.hits, 0) * ?1) AS pts, COUNT(*) AS played
     FROM manager_picks m
     JOIN play_players pl ON pl.player_id = m.player_id
     WHERE m.hits IS NOT NULL
       AND m.match_id >= ?2 AND m.match_id <= ?3
       ${skip.sql.replaceAll('match_id', 'm.match_id')}
     GROUP BY m.player_id, pl.nickname`
  ).bind(cfg.managerPointsPerHit, window.start, window.end + '\uffff', ...skip.binds).all()).results || [];
  return rows.map(r => ({ player_id: r.player_id, nickname: r.nickname, points: Number(r.pts) || 0, played: Number(r.played) || 0 }));
}

async function scoredRows(env, table, window, skipIds) {
  try {
    const skip = excludeSql(skipIds || [], 3);
    const rows = (await env.FANS.prepare(
      `SELECT t.player_id, pl.nickname, SUM(COALESCE(t.points, 0)) AS pts, COUNT(*) AS played
       FROM ${table} t
       JOIN play_players pl ON pl.player_id = t.player_id
       WHERE t.points IS NOT NULL
         AND t.match_id >= ?1 AND t.match_id <= ?2
         ${skip.sql.replaceAll('match_id', 't.match_id')}
       GROUP BY t.player_id, pl.nickname`
    ).bind(window.start, window.end + '\uffff', ...skip.binds).all()).results || [];
    return rows.map(r => ({ player_id: r.player_id, nickname: r.nickname, points: Number(r.pts) || 0, played: Number(r.played) || 0 }));
  } catch (e) {
    if (/no such table|D1_ERROR/i.test(String(e && e.message || e))) return [];
    throw e;
  }
}

function combineShield(puzzle, predictor, manager, scorer, fantasy, bingo, cfg) {
  const map = new Map();
  const add = (rows, key, scale) => {
    for (const r of rows) {
      const cur = map.get(r.player_id) || { player_id: r.player_id, nickname: r.nickname, played: 0, points: 0, puzzle: 0, predictor: 0, manager: 0, scorer: 0, fantasy: 0, bingo: 0 };
      cur.nickname = r.nickname || cur.nickname;
      cur[key] = (Number(r.points) || 0) * scale;
      cur.played += Number(r.played) || 0;
      cur.points = cur.puzzle + cur.predictor + cur.manager + cur.scorer + cur.fantasy + cur.bingo;
      map.set(r.player_id, cur);
    }
  };
  add(puzzle, 'puzzle', cfg.shieldPuzzleScale);
  add(predictor, 'predictor', cfg.shieldPredictorScale);
  add(manager, 'manager', cfg.shieldManagerScale);
  add(scorer, 'scorer', cfg.shieldScorerScale);
  add(fantasy, 'fantasy', cfg.shieldFantasyScale);
  add(bingo, 'bingo', cfg.shieldBingoScale);
  return [...map.values()];
}

export async function readTableSnapshot(env, scope, period) {
  try {
    const row = await env.FANS.prepare('SELECT payload, updated_at FROM play_table_snapshots WHERE scope = ?1 AND period = ?2').bind(scope, period).first();
    if (!row) return null;
    return { ...JSON.parse(row.payload), snapshot: true, updated_at: row.updated_at };
  } catch (e) {
    if (missingTable(e)) return null;
    throw e;
  }
}

export async function writeTableSnapshot(env, built) {
  const scope = built.scope === 'season' ? 'season' : 'month';
  const period = built.window && built.window.key;
  if (!period) return;
  const now = new Date().toISOString();
  try {
    await env.FANS.prepare(
      'INSERT INTO play_table_snapshots (scope, period, payload, updated_at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(scope, period) DO UPDATE SET payload = ?3, updated_at = ?4'
    ).bind(scope, period, JSON.stringify(built), now).run();
    const games = built.games || {};
    const stmts = [];
    for (const game of ['puzzle', 'predictor', 'manager', 'scorer', 'fantasy', 'bingo', 'shield']) {
      for (const row of games[game] || []) {
        stmts.push(env.FANS.prepare(
          `INSERT INTO play_player_game_points (player_id, scope, period, game, nickname, points, played, updated_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
           ON CONFLICT(player_id, scope, period, game) DO UPDATE SET nickname = ?5, points = ?6, played = ?7, updated_at = ?8`
        ).bind(row.player_id, scope, period, game, row.nickname || '', Number(row.points) || 0, Number(row.played) || 0, now));
      }
    }
    if (stmts.length && env.FANS.batch) await env.FANS.batch(stmts);
    else for (const stmt of stmts) await stmt.run();
  } catch (e) {
    if (!missingTable(e)) console.error('play table snapshot write failed', String(e));
  }
}

export async function buildTables(env, football, play, scope, month, skipIds) {
  const cfg = pointsConfig(play);
  const window = scope === 'season' ? seasonWindow(football, cfg) : monthWindow(month);
  const skip = skipIds || [];
  const key = `${scope}:${window.key}:${fingerprint(cfg, window)}:${skip.join(',')}`;
  const cached = await cacheGet(env, key);
  if (cached) return { ...cached, cached: true };

  const [puzzle, predictor, manager, scorer, fantasy, bingo] = await Promise.all([
    puzzleRows(env, cfg, window),
    predictorRows(env, window, skip),
    managerRows(env, cfg, window, skip),
    scoredRows(env, 'scorer_picks', window, skip),
    scoredRows(env, 'fantasy_locks', window, skip),
    scoredRows(env, 'bingo_picks', window, skip),
  ]);
  const payload = {
    scope: scope === 'season' ? 'season' : 'month',
    window,
    todayLabel: ddmmyyyy(londonDate()),
    points: cfg,
    games: {
      puzzle,
      predictor,
      manager,
      scorer,
      fantasy,
      bingo,
      shield: combineShield(puzzle, predictor, manager, scorer, fantasy, bingo, cfg),
    },
    tieBreak: 'Most points, then most played, then nickname A to Z. A remaining tie uses the anonymous player id, which is never shown.',
    xiNote: 'Manager challenge is the scored XI game. Pick your team now opens there.',
  };
  await cachePut(env, key, payload);
  await writeTableSnapshot(env, payload);
  return { ...payload, cached: false };
}

function emptyTables(play, football, scope, month) {
  const cfg = pointsConfig(play);
  const window = scope === 'season' ? seasonWindow(football, cfg) : monthWindow(month);
  return {
    scope: scope === 'season' ? 'season' : 'month',
    window,
    todayLabel: ddmmyyyy(londonDate()),
    points: cfg,
    games: { puzzle: [], predictor: [], manager: [], scorer: [], fantasy: [], bingo: [], shield: [] },
    tieBreak: 'Most points, then most played, then nickname A to Z. A remaining tie uses the anonymous player id, which is never shown.',
    xiNote: 'Manager challenge is the scored XI game. Pick your team now opens there.',
    snapshot: false,
    pending: true,
  };
}

async function loadGamePointBoard(env, play, football, scope, month) {
  const built = emptyTables(play, football, scope, month);
  try {
    const rows = (await env.FANS.prepare(
      'SELECT player_id, game, nickname, points, played FROM play_player_game_points WHERE scope = ?1 AND period = ?2'
    ).bind(built.scope, built.window.key).all()).results || [];
    if (!rows.length) return null;
    const games = { puzzle: [], predictor: [], manager: [], scorer: [], fantasy: [], bingo: [], shield: [] };
    for (const row of rows) {
      if (!games[row.game]) continue;
      games[row.game].push({
        player_id: row.player_id,
        nickname: row.nickname,
        points: Number(row.points) || 0,
        played: Number(row.played) || 0,
      });
    }
    for (const game of Object.keys(games)) {
      games[game].sort((a, b) => b.points - a.points || b.played - a.played || String(a.nickname).localeCompare(String(b.nickname)));
    }
    return { ...built, games, pending: false, snapshot: false };
  } catch (e) {
    if (missingTable(e)) return null;
    throw e;
  }
}

export async function loadTables(env, football, play, scope, month, skipIds) {
  const window = scope === 'season' ? seasonWindow(football, pointsConfig(play)) : monthWindow(month);
  const snap = await readTableSnapshot(env, scope === 'season' ? 'season' : 'month', window.key);
  if (snap && snap.games) return snap;
  const cheap = await loadGamePointBoard(env, play, football, scope, month);
  if (cheap) return cheap;
  return emptyTables(play, football, scope, month);
}

export function tablesResponse(built, game, youId, play) {
  const wanted = ['shield', 'puzzle', 'predictor', 'manager', 'scorer', 'fantasy', 'bingo'].includes(game) ? game : 'shield';
  const shield = wanted === 'shield';
  const shown = present(built.games[wanted] || [], youId, shield);
  return {
    ok: true,
    game: wanted,
    scope: built.scope,
    window: built.window,
    todayLabel: built.todayLabel,
    board: shown.board,
    me: shown.me,
    total: shown.total,
    points: built.points,
    tieBreak: built.tieBreak,
    xiNote: built.xiNote,
    sponsor: {
      name: (play && play.shieldSponsorName) || '',
      logo: (play && play.shieldSponsorLogo) || '',
    },
  };
}

export { DEFAULTS as TABLE_DEFAULTS };
