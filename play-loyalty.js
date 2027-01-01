// Loyalty wallet and badges. Reuses existing per-game scores. Does not change Supporters' Shield rules.

import { extraConfig } from './play-extra.js';
import { pointsConfig } from './play-tables.js';

export const DEFAULT_BADGES = [
  { id: 'first-game', name: 'First game', kind: 'play', rule: 'first-game', enabled: true },
  { id: 'all-six', name: 'All six games', kind: 'play', rule: 'all-six', enabled: true },
  { id: 'history-first', name: 'History quiz', kind: 'play', rule: 'history-first', enabled: true },
  { id: 'streak-7', name: '7-day puzzle streak', kind: 'streak', rule: 'puzzle-streak', threshold: 7, enabled: true },
  { id: 'streak-30', name: '30-day puzzle streak', kind: 'streak', rule: 'puzzle-streak', threshold: 30, enabled: true },
  { id: 'share-card', name: 'Share card used', kind: 'share', rule: 'share-card', enabled: true },
  { id: 'first-stamp', name: 'First Milltown stamp', kind: 'play', rule: 'first-stamp', enabled: true },
];

function missingTable(err) {
  return /no such table|D1_ERROR/i.test(String(err && err.message || err));
}

export function badgeConfig(play) {
  const list = Array.isArray(play && play.badges) && play.badges.length ? play.badges : DEFAULT_BADGES;
  return list.filter(b => b && b.id && b.enabled !== false).map(b => ({
    id: String(b.id).slice(0, 40),
    name: String(b.name || b.id).slice(0, 60),
    kind: String(b.kind || 'play'),
    rule: String(b.rule || b.id),
    threshold: Number(b.threshold) || 0,
    enabled: b.enabled !== false,
  }));
}

export function puzzleAward(row, cfg) {
  if (!row || !row.solved) return 0;
  const attempts = Number(row.attempts) || 1;
  const base = Math.max(cfg.puzzleSolvePoints - ((attempts - 1) * cfg.puzzleGuessPenalty), cfg.puzzleMinSolvePoints);
  const streak = Number(row.streak) || 0;
  const bonus = streak > 0 && cfg.puzzleStreakEvery && (streak % cfg.puzzleStreakEvery) === 0 ? cfg.puzzleStreakBonus : 0;
  return base + bonus;
}

async function upsertLedger(env, playerId, key, source, points, now) {
  await env.FANS.prepare(
    `INSERT INTO play_ledger (player_id, idempotency_key, source, points, created_at, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?5)
     ON CONFLICT(idempotency_key) DO UPDATE SET points = ?4, updated_at = ?5`
  ).bind(playerId, key, source, points, now).run();
}

async function refreshWallet(env, playerId, now) {
  const row = await env.FANS.prepare('SELECT COALESCE(SUM(points), 0) AS n FROM play_ledger WHERE player_id = ?1').bind(playerId).first();
  const points = Number(row && row.n) || 0;
  await env.FANS.prepare(
    'INSERT INTO play_wallet (player_id, points, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(player_id) DO UPDATE SET points = ?2, updated_at = ?3'
  ).bind(playerId, points, now).run();
  return points;
}

async function all(env, sql, ...binds) {
  try {
    return (await env.FANS.prepare(sql).bind(...binds).all()).results || [];
  } catch (e) {
    if (missingTable(e)) return [];
    throw e;
  }
}

export async function recordShare(env, playerId) {
  if (!env.FANS || !playerId) return;
  try {
    await env.FANS.prepare(
      'INSERT INTO play_player_shares (player_id, first_shared_at) VALUES (?1, ?2) ON CONFLICT(player_id) DO NOTHING'
    ).bind(playerId, new Date().toISOString()).run();
  } catch (e) {
    if (!missingTable(e)) console.error('share badge record failed', String(e));
  }
}

export async function creditWallet(env, playerId, play, hint) {
  if (!env.FANS || !playerId) return { points: 0, badges: [] };
  const source = hint && hint.source;
  if (!source || source === 'share') {
    await awardBadges(env, playerId, play);
    return walletView(env, playerId, play);
  }
  const now = new Date().toISOString();
  const cfg = pointsConfig(play);
  try {
    if (source === 'puzzle' && hint.roundId) {
      const row = await env.FANS.prepare('SELECT puzzle_date, solved, attempts, streak FROM puzzle_results WHERE player_id = ?1 AND puzzle_date = ?2').bind(playerId, hint.roundId).first();
      if (row) await upsertLedger(env, playerId, `puzzle:${playerId}:${row.puzzle_date}`, 'puzzle', puzzleAward(row, cfg), now);
    } else if (source === 'history' && hint.roundId) {
      const pts = (Number(hint.score) || 0) * (Number(play && play.historyQuizPoints) || 1);
      await upsertLedger(env, playerId, `history:${playerId}:${hint.roundId}`, 'history', pts, now);
    } else if (source === 'checkin' && hint.matchId) {
      const stampPts = Number(play && play.checkinPoints);
      const checkinPoints = Number.isFinite(stampPts) ? Math.max(0, Math.min(10, Math.round(stampPts))) : 2;
      await upsertLedger(env, playerId, `checkin:${playerId}:${hint.matchId}`, 'checkin', checkinPoints, now);
    } else if (source === 'predict' && hint.matchId) {
      const row = await env.FANS.prepare('SELECT points FROM predictions WHERE player_id = ?1 AND match_id = ?2').bind(playerId, hint.matchId).first();
      if (row && row.points != null) await upsertLedger(env, playerId, `predict:${playerId}:${hint.matchId}`, 'predict', Number(row.points) || 0, now);
    } else if (source === 'manager' && hint.matchId) {
      const row = await env.FANS.prepare('SELECT hits FROM manager_picks WHERE player_id = ?1 AND match_id = ?2').bind(playerId, hint.matchId).first();
      if (row && row.hits != null) await upsertLedger(env, playerId, `manager:${playerId}:${hint.matchId}`, 'manager', (Number(row.hits) || 0) * cfg.managerPointsPerHit, now);
    } else if (['scorer', 'fantasy', 'bingo'].includes(source) && hint.matchId) {
      const table = source === 'scorer' ? 'scorer_picks' : source === 'fantasy' ? 'fantasy_locks' : 'bingo_picks';
      const row = await env.FANS.prepare(`SELECT points FROM ${table} WHERE player_id = ?1 AND match_id = ?2`).bind(playerId, hint.matchId).first();
      if (row && row.points != null) await upsertLedger(env, playerId, `${source}:${playerId}:${hint.matchId}`, source, Number(row.points) || 0, now);
    } else {
      return syncWallet(env, playerId, play);
    }
    const points = await refreshWallet(env, playerId, now);
    const badges = await awardBadges(env, playerId, play);
    return { points, badges };
  } catch (e) {
    if (missingTable(e)) return { points: 0, badges: [], unavailable: true };
    throw e;
  }
}

export async function creditScoredPlayers(env, play, source, matchId) {
  if (!env.FANS || !matchId) return;
  const table = { predict: 'predictions', manager: 'manager_picks', scorer: 'scorer_picks', fantasy: 'fantasy_locks', bingo: 'bingo_picks' }[source];
  if (!table) return;
  try {
    const rows = (await env.FANS.prepare(`SELECT player_id FROM ${table} WHERE match_id = ?1`).bind(matchId).all()).results || [];
    for (const row of rows) await creditWallet(env, row.player_id, play, { source, matchId });
  } catch (e) {
    if (!missingTable(e)) console.error('wallet credit after scoring failed', String(e));
  }
}

export async function syncWallet(env, playerId, play) {
  if (!env.FANS || !playerId) return { points: 0, badges: [] };
  const now = new Date().toISOString();
  const cfg = pointsConfig(play);
  const extra = extraConfig(play);
  try {
    const puzzles = await all(env, 'SELECT puzzle_date, solved, attempts, streak FROM puzzle_results WHERE player_id = ?1', playerId);
    for (const row of puzzles) {
      await upsertLedger(env, playerId, `puzzle:${playerId}:${row.puzzle_date}`, 'puzzle', puzzleAward(row, cfg), now);
    }
    const preds = await all(env, 'SELECT match_id, points FROM predictions WHERE player_id = ?1 AND points IS NOT NULL', playerId);
    for (const row of preds) {
      await upsertLedger(env, playerId, `predict:${playerId}:${row.match_id}`, 'predict', Number(row.points) || 0, now);
    }
    const managers = await all(env, 'SELECT match_id, hits FROM manager_picks WHERE player_id = ?1 AND hits IS NOT NULL', playerId);
    for (const row of managers) {
      await upsertLedger(env, playerId, `manager:${playerId}:${row.match_id}`, 'manager', (Number(row.hits) || 0) * cfg.managerPointsPerHit, now);
    }
    const scorers = await all(env, 'SELECT match_id, points FROM scorer_picks WHERE player_id = ?1 AND points IS NOT NULL', playerId);
    for (const row of scorers) {
      await upsertLedger(env, playerId, `scorer:${playerId}:${row.match_id}`, 'scorer', Number(row.points) || 0, now);
    }
    const fantasy = await all(env, 'SELECT match_id, points FROM fantasy_locks WHERE player_id = ?1 AND points IS NOT NULL', playerId);
    for (const row of fantasy) {
      await upsertLedger(env, playerId, `fantasy:${playerId}:${row.match_id}`, 'fantasy', Number(row.points) || 0, now);
    }
    const bingo = await all(env, 'SELECT match_id, points FROM bingo_picks WHERE player_id = ?1 AND points IS NOT NULL', playerId);
    for (const row of bingo) {
      await upsertLedger(env, playerId, `bingo:${playerId}:${row.match_id}`, 'bingo', Number(row.points) || 0, now);
    }
    const history = await all(env, 'SELECT round_id, score FROM history_quiz_results WHERE player_id = ?1', playerId);
    const historyPts = Number(play && play.historyQuizPoints) || 1;
    for (const row of history) {
      await upsertLedger(env, playerId, `history:${playerId}:${row.round_id}`, 'history', (Number(row.score) || 0) * historyPts, now);
    }
    const stamps = await all(env, 'SELECT match_id FROM checkin_stamps WHERE player_id = ?1', playerId);
    const stampPts = Number(play && play.checkinPoints);
    const checkinPoints = Number.isFinite(stampPts) ? Math.max(0, Math.min(10, Math.round(stampPts))) : 2;
    for (const row of stamps) {
      await upsertLedger(env, playerId, `checkin:${playerId}:${row.match_id}`, 'checkin', checkinPoints, now);
    }
    const points = await refreshWallet(env, playerId, now);
    const badges = await awardBadges(env, playerId, play, { puzzles, history, stamps });
    return { points, badges, extra };
  } catch (e) {
    if (missingTable(e)) return { points: 0, badges: [], unavailable: true };
    throw e;
  }
}

async function playedGames(env, playerId) {
  const checks = [
    ['puzzle', 'SELECT 1 AS n FROM puzzle_results WHERE player_id = ?1 LIMIT 1'],
    ['predict', 'SELECT 1 AS n FROM predictions WHERE player_id = ?1 LIMIT 1'],
    ['manager', 'SELECT 1 AS n FROM manager_picks WHERE player_id = ?1 LIMIT 1'],
    ['scorer', 'SELECT 1 AS n FROM scorer_picks WHERE player_id = ?1 LIMIT 1'],
    ['fantasy', 'SELECT 1 AS n FROM fantasy_squads WHERE player_id = ?1 LIMIT 1'],
    ['bingo', 'SELECT 1 AS n FROM bingo_picks WHERE player_id = ?1 LIMIT 1'],
  ];
  const played = [];
  for (const [game, sql] of checks) {
    try {
      const row = await env.FANS.prepare(sql).bind(playerId).first();
      if (row) played.push(game);
    } catch (e) {
      if (!missingTable(e)) throw e;
    }
  }
  return played;
}

export async function awardBadges(env, playerId, play, cached) {
  const defs = badgeConfig(play);
  const now = new Date().toISOString();
  const played = await playedGames(env, playerId);
  const puzzles = cached && cached.puzzles ? cached.puzzles : await all(env, 'SELECT streak FROM puzzle_results WHERE player_id = ?1', playerId);
  const maxStreak = puzzles.reduce((m, r) => Math.max(m, Number(r.streak) || 0), 0);
  let shared = false, history = false, stamps = 0;
  try {
    shared = !!(await env.FANS.prepare('SELECT 1 AS n FROM play_player_shares WHERE player_id = ?1').bind(playerId).first());
  } catch (e) { if (!missingTable(e)) throw e; }
  try {
    history = !!(await env.FANS.prepare('SELECT 1 AS n FROM history_quiz_results WHERE player_id = ?1 LIMIT 1').bind(playerId).first());
  } catch (e) { if (!missingTable(e)) throw e; }
  try {
    stamps = Number((await env.FANS.prepare('SELECT COUNT(*) AS n FROM checkin_stamps WHERE player_id = ?1').bind(playerId).first() || {}).n) || 0;
  } catch (e) { if (!missingTable(e)) throw e; }

  const earned = [];
  for (const badge of defs) {
    let ok = false;
    if (badge.rule === 'first-game') ok = played.length > 0 || history || stamps > 0;
    else if (badge.rule === 'all-six') ok = ['puzzle', 'predict', 'manager', 'scorer', 'fantasy', 'bingo'].every(g => played.includes(g));
    else if (badge.rule === 'history-first') ok = history;
    else if (badge.rule === 'puzzle-streak') ok = maxStreak >= (badge.threshold || 7);
    else if (badge.rule === 'share-card') ok = shared;
    else if (badge.rule === 'first-stamp') ok = stamps > 0;
    if (!ok) continue;
    await env.FANS.prepare(
      'INSERT INTO play_player_badges (player_id, badge_id, awarded_at) VALUES (?1, ?2, ?3) ON CONFLICT(player_id, badge_id) DO NOTHING'
    ).bind(playerId, badge.id, now).run();
    earned.push(badge);
  }
  const rows = await all(env, 'SELECT badge_id, awarded_at FROM play_player_badges WHERE player_id = ?1', playerId);
  const byId = new Map(defs.map(b => [b.id, b]));
  return rows.map(r => ({ id: r.badge_id, name: (byId.get(r.badge_id) || {}).name || r.badge_id, awardedAt: r.awarded_at }));
}

export async function walletSummary(env, playerId, play) {
  if (!env.FANS || !playerId) return { points: 0, badges: [] };
  try {
    const row = await env.FANS.prepare(
      `SELECT
         (SELECT points FROM play_wallet WHERE player_id = ?1) AS points,
         (SELECT group_concat(badge_id) FROM play_player_badges WHERE player_id = ?1) AS badges`
    ).bind(playerId).first();
    const defs = badgeConfig(play);
    const byId = new Map(defs.map(b => [b.id, b]));
    const badgeList = ids => String(ids || '').split(',').filter(Boolean).map(id => ({ id, name: (byId.get(id) || {}).name || id }));
    if (row && row.points != null) {
      return { points: Number(row.points) || 0, badges: badgeList(row.badges) };
    }
    const ledger = await env.FANS.prepare('SELECT COUNT(*) AS n, COALESCE(SUM(points), 0) AS points FROM play_ledger WHERE player_id = ?1').bind(playerId).first();
    if (ledger && Number(ledger.n) > 0) {
      const points = await refreshWallet(env, playerId, new Date().toISOString());
      return { points, badges: badgeList(row && row.badges), backfilled: true };
    }
    const synced = await syncWallet(env, playerId, play);
    return {
      points: Number(synced.points) || 0,
      badges: (synced.badges || []).map(b => ({ id: b.id, name: b.name || b.id })),
      backfilled: true,
      unavailable: !!synced.unavailable,
    };
  } catch (e) {
    if (missingTable(e)) return { points: 0, badges: [], unavailable: true };
    throw e;
  }
}

export async function walletView(env, playerId, play) {
  if (!env.FANS || !playerId) return { points: 0, badges: [], ledger: [] };
  try {
    const wallet = await env.FANS.prepare('SELECT points FROM play_wallet WHERE player_id = ?1').bind(playerId).first();
    if (!wallet) {
      const synced = await syncWallet(env, playerId, play);
      const ledger = await all(env, 'SELECT source, points, idempotency_key, updated_at FROM play_ledger WHERE player_id = ?1 ORDER BY updated_at DESC LIMIT 40', playerId);
      return {
        points: synced.points || 0,
        badges: synced.badges || [],
        ledger: ledger.map(r => ({ source: r.source, points: r.points, key: r.idempotency_key, updatedAt: r.updated_at })),
        unavailable: !!synced.unavailable,
      };
    }
    const badges = await awardBadges(env, playerId, play);
    const ledger = await all(env, 'SELECT source, points, idempotency_key, updated_at FROM play_ledger WHERE player_id = ?1 ORDER BY updated_at DESC LIMIT 40', playerId);
    return {
      points: Number(wallet.points) || 0,
      badges,
      ledger: ledger.map(r => ({ source: r.source, points: r.points, key: r.idempotency_key, updatedAt: r.updated_at })),
    };
  } catch (e) {
    if (missingTable(e)) return { points: 0, badges: [], ledger: [], unavailable: true };
    throw e;
  }
}
