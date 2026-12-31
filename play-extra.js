// Pick the scorer, Fantasy Point and Matchday bingo.
// Scoring uses stored match facts from API-Football, or CMS line-ups and scorers when the API is unavailable.

const FINISHED = ['FT', 'AET', 'PEN'];

function missingTable(err) {
  return /no such table|D1_ERROR/i.test(String(err && err.message || err));
}
function normName(s) {
  return String(s || '').toLowerCase().replace(/[^a-z]/g, '');
}
function samePlayer(a, b) {
  const A = normName(a), B = normName(b);
  if (!A || !B) return false;
  return A === B || A.endsWith(B) || B.endsWith(A);
}
function int(v, fallback, min, max) {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

export const EXTRA_DEFAULTS = {
  scorerGoalPoints: 3,
  scorerFirstBonus: 2,
  fantasyBudget: 30,
  fantasySquadSize: 5,
  fantasyFreeTransfers: 1,
  fantasyPriceGK: 6,
  fantasyPriceDEF: 5,
  fantasyPriceMID: 6,
  fantasyPriceATT: 7,
  fantasyPriceAny: 5,
  fantasyAppear: 1,
  fantasyGoalGK: 6,
  fantasyGoalDEF: 6,
  fantasyGoalMID: 5,
  fantasyGoalATT: 4,
  fantasyAssist: 3,
  fantasyCleanSheet: 4,
  fantasyYellow: -1,
  fantasyRed: -3,
  fantasyMotm: 3,
  bingoEventPoints: 2,
  bingoAllBonus: 3,
  shieldScorerScale: 2,
  shieldFantasyScale: 1,
  shieldBingoScale: 1,
};

export const DEFAULT_BINGO = [
  { id: 'early-goal', label: 'Warrenpoint score in the first 15 minutes', check: 'earlyGoal' },
  { id: 'clean-sheet', label: 'Warrenpoint keep a clean sheet', check: 'cleanSheet' },
  { id: 'penalty', label: 'A penalty is awarded', check: 'penalty' },
  { id: 'both-score', label: 'Both teams score', check: 'bothScore' },
  { id: 'town-score', label: 'Warrenpoint score at least once', check: 'townScore' },
  { id: 'two-goals', label: 'Warrenpoint score two or more', check: 'twoGoals' },
];

export function extraConfig(play) {
  const p = play || {};
  const d = EXTRA_DEFAULTS;
  return {
    scorerGoalPoints: int(p.scorerGoalPoints, d.scorerGoalPoints, 0, 20),
    scorerFirstBonus: int(p.scorerFirstBonus, d.scorerFirstBonus, 0, 10),
    fantasyBudget: int(p.fantasyBudget, d.fantasyBudget, 10, 80),
    fantasySquadSize: int(p.fantasySquadSize, d.fantasySquadSize, 5, 5),
    fantasyFreeTransfers: int(p.fantasyFreeTransfers, d.fantasyFreeTransfers, 0, 5),
    fantasyPriceGK: int(p.fantasyPriceGK, d.fantasyPriceGK, 1, 20),
    fantasyPriceDEF: int(p.fantasyPriceDEF, d.fantasyPriceDEF, 1, 20),
    fantasyPriceMID: int(p.fantasyPriceMID, d.fantasyPriceMID, 1, 20),
    fantasyPriceATT: int(p.fantasyPriceATT, d.fantasyPriceATT, 1, 20),
    fantasyPriceAny: int(p.fantasyPriceAny, d.fantasyPriceAny, 1, 20),
    fantasyAppear: int(p.fantasyAppear, d.fantasyAppear, 0, 10),
    fantasyGoalGK: int(p.fantasyGoalGK, d.fantasyGoalGK, 0, 15),
    fantasyGoalDEF: int(p.fantasyGoalDEF, d.fantasyGoalDEF, 0, 15),
    fantasyGoalMID: int(p.fantasyGoalMID, d.fantasyGoalMID, 0, 15),
    fantasyGoalATT: int(p.fantasyGoalATT, d.fantasyGoalATT, 0, 15),
    fantasyAssist: int(p.fantasyAssist, d.fantasyAssist, 0, 10),
    fantasyCleanSheet: int(p.fantasyCleanSheet, d.fantasyCleanSheet, 0, 10),
    fantasyYellow: int(p.fantasyYellow, d.fantasyYellow, -10, 0),
    fantasyRed: int(p.fantasyRed, d.fantasyRed, -15, 0),
    fantasyMotm: int(p.fantasyMotm, d.fantasyMotm, 0, 10),
    bingoEventPoints: int(p.bingoEventPoints, d.bingoEventPoints, 0, 10),
    bingoAllBonus: int(p.bingoAllBonus, d.bingoAllBonus, 0, 10),
    shieldScorerScale: int(p.shieldScorerScale, d.shieldScorerScale, 0, 10),
    shieldFantasyScale: int(p.shieldFantasyScale, d.shieldFantasyScale, 0, 10),
    shieldBingoScale: int(p.shieldBingoScale, d.shieldBingoScale, 0, 10),
    playerPrices: p.playerPrices && typeof p.playerPrices === 'object' ? p.playerPrices : {},
    bingoEvents: Array.isArray(p.bingoEvents) && p.bingoEvents.length ? p.bingoEvents.filter(e => e && e.id && e.label && e.check) : DEFAULT_BINGO,
  };
}

export function playerPrice(player, cfg) {
  if (player && cfg.playerPrices[player.name] != null) return int(cfg.playerPrices[player.name], cfg.fantasyPriceAny, 1, 20);
  const pos = String(player && player.position || '');
  if (/keeper/i.test(pos)) return cfg.fantasyPriceGK;
  if (/def/i.test(pos)) return cfg.fantasyPriceDEF;
  if (/mid/i.test(pos)) return cfg.fantasyPriceMID;
  if (/att|forward|striker/i.test(pos)) return cfg.fantasyPriceATT;
  return cfg.fantasyPriceAny;
}

function goalPoints(player, cfg) {
  const pos = String(player && player.position || '');
  if (/keeper/i.test(pos)) return cfg.fantasyGoalGK;
  if (/def/i.test(pos)) return cfg.fantasyGoalDEF;
  if (/mid/i.test(pos)) return cfg.fantasyGoalMID;
  if (/att|forward|striker/i.test(pos)) return cfg.fantasyGoalATT;
  return cfg.fantasyGoalMID;
}

async function fixtureIdFor(env, data, fx, helpers) {
  if (fx.id) return fx.id;
  if (!env.API_FOOTBALL_KEY || !helpers.askFootballApi) return null;
  try {
    const list = await helpers.askFootballApi(env, `/fixtures?team=${data.team}&season=${data.season}&date=${fx.date}`);
    const found = (list || []).find(f => f.teams.home.id === fx.home.id && f.teams.away.id === fx.away.id);
    return found && found.fixture && found.fixture.id;
  } catch (e) {
    return null;
  }
}

function parseCmsScorers(list) {
  return (list || []).map(s => {
    const m = String(s).match(/^(.*?)\s+(\d+)/);
    return m ? { name: m[1].trim(), minute: Number(m[2]), own: /own/i.test(s), penalty: /pen/i.test(s) } : { name: String(s), minute: 0, own: false, penalty: false };
  });
}

export async function loadFacts(env, url, data, fx, helpers, matchId) {
  try {
    const saved = await env.FANS.prepare('SELECT facts_json FROM play_match_facts WHERE match_id = ?1').bind(matchId).first();
    if (saved && saved.facts_json) return JSON.parse(saved.facts_json);
  } catch (e) {
    if (!missingTable(e)) throw e;
  }

  const facts = {
    townGoals: [],
    opponentGoals: 0,
    townScore: 0,
    events: [],
    lineup: [],
    assistsKnown: false,
    penaltiesKnown: false,
    cardsKnown: false,
    source: 'none',
    gaps: [],
  };
  const home = fx.home.id === data.team;
  facts.townScore = home ? Number(fx.gh) || 0 : Number(fx.ga) || 0;
  facts.opponentGoals = home ? Number(fx.ga) || 0 : Number(fx.gh) || 0;

  const cms = await helpers.readJson(env, url, '/content/matches.json') || { matches: [] };
  const opp = home ? fx.away.name : fx.home.name;
  const detail = (cms.matches || []).find(m => m.date === fx.date && (!m.opponent || opp.toLowerCase().includes(String(m.opponent).toLowerCase().split(' ')[0])));
  if (detail) {
    facts.lineup = detail.lineup || [];
    facts.townGoals = parseCmsScorers(detail.scorers).filter(g => !g.own);
    facts.source = 'cms';
    facts.gaps.push('CMS scorers have no assist, card or penalty detail.');
  }

  const fixtureId = await fixtureIdFor(env, data, fx, helpers);
  if (fixtureId && env.API_FOOTBALL_KEY && helpers.askFootballApi) {
    try {
      const events = await helpers.askFootballApi(env, `/fixtures/events?fixture=${fixtureId}`);
      const lines = await helpers.askFootballApi(env, `/fixtures/lineups?fixture=${fixtureId}`);
      const side = (lines || []).find(l => l.team && l.team.id === data.team);
      const start = ((side && side.startXI) || []).map(x => x.player && x.player.name).filter(Boolean);
      const bench = ((side && side.substitutes) || []).map(x => x.player && x.player.name).filter(Boolean);
      facts.events = events || [];
      facts.lineup = start.concat(bench);
      facts.townGoals = (events || []).filter(e => e.team && e.team.id === data.team && e.type === 'Goal' && !/own goal/i.test(e.detail || '')).map(e => ({
        name: e.player && e.player.name, minute: e.time && e.time.elapsed, own: false, penalty: /penalty/i.test(e.detail || ''), assist: e.assist && e.assist.name,
      }));
      facts.assistsKnown = (events || []).some(e => e.assist && e.assist.name);
      facts.penaltiesKnown = true;
      facts.cardsKnown = (events || []).some(e => e.type === 'Card');
      facts.source = 'api';
      facts.gaps = [];
      if (!facts.assistsKnown) facts.gaps.push('API-Football returned no assist names for this fixture.');
      if (!facts.cardsKnown) facts.gaps.push('API-Football returned no card events for this fixture.');
    } catch (e) {
      facts.gaps.push('API-Football events could not be loaded.');
    }
  } else if (facts.source !== 'cms') {
    facts.gaps.push('No API-Football key or CMS match record, so only the final score can be used.');
  }

  try {
    await env.FANS.prepare('INSERT INTO play_match_facts (match_id, fixture_id, facts_json, source, updated_at) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(match_id) DO UPDATE SET facts_json = ?3, source = ?4, updated_at = ?5').bind(matchId, fixtureId || null, JSON.stringify(facts), facts.source, new Date().toISOString()).run();
  } catch (e) {
    if (!missingTable(e)) console.error('match facts save failed', String(e));
  }
  return facts;
}

function firstTownScorer(facts) {
  const goals = (facts.townGoals || []).filter(g => g && g.name && !g.own).sort((a, b) => (a.minute || 0) - (b.minute || 0));
  return goals[0] || null;
}

export function scorerPoints(pick, facts, cfg) {
  const goals = (facts.townGoals || []).filter(g => samePlayer(g.name, pick) && !g.own);
  if (!goals.length) return 0;
  const first = firstTownScorer(facts);
  return cfg.scorerGoalPoints + (first && samePlayer(first.name, pick) ? cfg.scorerFirstBonus : 0);
}

function bingoHappened(check, facts) {
  const goals = facts.townGoals || [];
  if (check === 'earlyGoal') return goals.some(g => (g.minute || 99) <= 15);
  if (check === 'cleanSheet') return Number(facts.opponentGoals) === 0 && facts.townScore != null;
  if (check === 'penalty') return facts.penaltiesKnown && ((facts.events || []).some(e => /penalty/i.test(e.detail || '') || /penalty/i.test(e.type || '')) || goals.some(g => g.penalty));
  if (check === 'bothScore') return Number(facts.townScore) > 0 && Number(facts.opponentGoals) > 0;
  if (check === 'townScore') return Number(facts.townScore) > 0;
  if (check === 'twoGoals') return Number(facts.townScore) >= 2;
  return false;
}

export function bingoPoints(picks, facts, cfg) {
  const hits = (picks || []).filter(id => {
    const ev = cfg.bingoEvents.find(e => e.id === id);
    return ev && bingoHappened(ev.check, facts);
  });
  return hits.length * cfg.bingoEventPoints + (hits.length === 3 ? cfg.bingoAllBonus : 0);
}

async function motmWinner(env, matchId) {
  try {
    const rows = (await env.FANS.prepare('SELECT player_name, COUNT(*) AS n FROM motm_votes WHERE match_id = ?1 GROUP BY player_name ORDER BY n DESC LIMIT 1').bind(matchId).all()).results || [];
    return rows[0] && rows[0].player_name;
  } catch (e) {
    return '';
  }
}

export function fantasyPoints(lock, facts, squad, cfg, motm) {
  const players = (squad.players || []);
  let total = 0;
  for (const name of lock.players || []) {
    const p = players.find(x => x.name === name) || { name };
    const appeared = (facts.lineup || []).some(n => samePlayer(n, name));
    let pts = appeared ? cfg.fantasyAppear : 0;
    const goals = (facts.townGoals || []).filter(g => samePlayer(g.name, name) && !g.own).length;
    pts += goals * goalPoints(p, cfg);
    if (facts.assistsKnown) pts += (facts.townGoals || []).filter(g => samePlayer(g.assist, name)).length * cfg.fantasyAssist;
    const def = /keeper|def/i.test(p.position || '');
    if (appeared && def && Number(facts.opponentGoals) === 0) pts += cfg.fantasyCleanSheet;
    if (facts.cardsKnown) {
      for (const e of facts.events || []) {
        if (!samePlayer(e.player && e.player.name, name) || e.type !== 'Card') continue;
        pts += /red/i.test(e.detail || '') ? cfg.fantasyRed : cfg.fantasyYellow;
      }
    }
    if (motm && samePlayer(motm, name)) pts += cfg.fantasyMotm;
    if (samePlayer(lock.captain, name)) pts *= 2;
    total += pts;
  }
  return total;
}

export async function scoreExtraGames(env, url, data, helpers, matchIdFn, findFixture, isFriendly) {
  const cfg = extraConfig(helpers.play);
  const squad = await helpers.readJson(env, url, '/content/squad.json') || { players: [] };
  try {
    const scorers = (await env.FANS.prepare('SELECT player_id, match_id, player_name FROM scorer_picks WHERE points IS NULL').all()).results || [];
    for (const row of scorers) {
      const fx = findFixture(data, row.match_id);
      if (!fx || !FINISHED.includes(fx.status) || isFriendly(fx)) continue;
      const facts = await loadFacts(env, url, data, fx, helpers, row.match_id);
      if (facts.source === 'none' && !(facts.townGoals || []).length) continue;
      await env.FANS.prepare('UPDATE scorer_picks SET points = ?1 WHERE player_id = ?2 AND match_id = ?3').bind(scorerPoints(row.player_name, facts, cfg), row.player_id, row.match_id).run();
    }
    const bingos = (await env.FANS.prepare('SELECT player_id, match_id, events_json FROM bingo_picks WHERE points IS NULL').all()).results || [];
    for (const row of bingos) {
      const fx = findFixture(data, row.match_id);
      if (!fx || !FINISHED.includes(fx.status) || isFriendly(fx)) continue;
      const facts = await loadFacts(env, url, data, fx, helpers, row.match_id);
      let picks = [];
      try { picks = JSON.parse(row.events_json); } catch (e) { picks = []; }
      await env.FANS.prepare('UPDATE bingo_picks SET points = ?1 WHERE player_id = ?2 AND match_id = ?3').bind(bingoPoints(picks, facts, cfg), row.player_id, row.match_id).run();
    }
    const locks = (await env.FANS.prepare('SELECT player_id, match_id, players_json, captain FROM fantasy_locks WHERE points IS NULL').all()).results || [];
    for (const row of locks) {
      const fx = findFixture(data, row.match_id);
      if (!fx || !FINISHED.includes(fx.status) || isFriendly(fx)) continue;
      const facts = await loadFacts(env, url, data, fx, helpers, row.match_id);
      const motm = await motmWinner(env, row.match_id);
      const pts = fantasyPoints({ players: JSON.parse(row.players_json || '[]'), captain: row.captain }, facts, squad, cfg, motm);
      await env.FANS.prepare('UPDATE fantasy_locks SET points = ?1 WHERE player_id = ?2 AND match_id = ?3').bind(pts, row.player_id, row.match_id).run();
    }
  } catch (e) {
    if (!missingTable(e)) throw e;
  }
}

export async function lockFantasySquads(env, matchId) {
  try {
    const squads = (await env.FANS.prepare('SELECT player_id, players_json, captain FROM fantasy_squads').all()).results || [];
    const now = new Date().toISOString();
    for (const row of squads) {
      await env.FANS.prepare('INSERT OR IGNORE INTO fantasy_locks (player_id, match_id, players_json, captain, points, created_at) VALUES (?1, ?2, ?3, ?4, NULL, ?5)').bind(row.player_id, matchId, row.players_json, row.captain, now).run();
    }
  } catch (e) {
    if (!missingTable(e)) throw e;
  }
}
