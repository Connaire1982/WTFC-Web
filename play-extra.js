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

async function cachedApi(env, key, loader) {
  if (env.SCORES) {
    try {
      const hit = await env.SCORES.get(key, { type: 'json' });
      if (hit) return hit;
    } catch (e) {}
  }
  const value = await loader();
  if (env.SCORES && value) {
    try { await env.SCORES.put(key, JSON.stringify(value), { expirationTtl: 60 * 60 * 24 * 30 }); } catch (e) {}
  }
  return value;
}

async function fixtureIdFor(env, data, fx, helpers) {
  if (fx.id) return { id: fx.id, note: '' };
  if (!env.API_FOOTBALL_KEY) return { id: null, note: 'No API_FOOTBALL_KEY, so the API-Football fixture id was not looked up.' };
  if (!helpers.askFootballApi) return { id: null, note: 'API-Football helper is missing, so the fixture id was not looked up.' };
  try {
    const list = await cachedApi(env, `fx-date-${data.team}-${data.season}-${fx.date}`, () => helpers.askFootballApi(env, `/fixtures?team=${data.team}&season=${data.season}&date=${fx.date}`));
    if (!list || !list.length) return { id: null, note: `API-Football returned no fixtures for ${fx.date}.` };
    const found = list.find(f => f.teams && f.teams.home && f.teams.away && f.teams.home.id === fx.home.id && f.teams.away.id === fx.away.id);
    if (!found || !found.fixture || !found.fixture.id) return { id: null, note: `API-Football returned ${list.length} fixture(s) on ${fx.date}, but none matched team ids ${fx.home.id} and ${fx.away.id}.` };
    fx.id = found.fixture.id;
    return { id: found.fixture.id, note: '' };
  } catch (e) {
    return { id: null, note: 'API-Football fixture lookup failed: ' + String(e && e.message || e) };
  }
}

function parseCmsScorers(list) {
  return (list || []).map(s => {
    const m = String(s).match(/^(.*?)\s+(\d+)/);
    return m ? { name: m[1].trim(), minute: Number(m[2]), own: /own/i.test(s), penalty: /pen/i.test(s) } : { name: String(s), minute: 0, own: false, penalty: false };
  });
}

function cmsDetail(cms, fx, teamId) {
  const home = fx.home.id === teamId;
  const opp = home ? fx.away.name : fx.home.name;
  return ((cms && cms.matches) || []).find(m => m.date === fx.date && (!m.opponent || opp.toLowerCase().includes(String(m.opponent).toLowerCase().split(' ')[0]))) || null;
}

function parseCmsCards(list) {
  return (list || []).map(row => {
    const text = String(row);
    const red = /red/i.test(text);
    const name = text.replace(/\b(yellow|red)\b/ig, '').replace(/\d+.*/, '').trim();
    return { type: 'Card', detail: red ? 'Red Card' : 'Yellow Card', player: { name } };
  }).filter(e => e.player.name);
}

function recentFixture(fx) {
  const then = Date.parse(fx.date + 'T12:00:00Z');
  return Number.isFinite(then) && (Date.now() - then) < 14 * 86400000;
}

export function bingoCanVerify(check, facts, env) {
  if (['cleanSheet', 'bothScore', 'townScore', 'twoGoals'].includes(check)) return true;
  if (check === 'earlyGoal') return !!(facts && (facts.source === 'api' || (facts.townGoals || []).some(g => g.minute)));
  if (check === 'penalty') return !!(facts && facts.penaltiesKnown) || !!(env && env.API_FOOTBALL_KEY);
  return false;
}

export async function loadFacts(env, url, data, fx, helpers, matchId) {
  const cms = await helpers.readJson(env, url, '/content/matches.json') || { matches: [] };
  const detail = cmsDetail(cms, fx, data.team);
  const cmsKey = JSON.stringify(detail || {});
  let saved = null;
  try {
    saved = await env.FANS.prepare('SELECT facts_json, source, updated_at, fixture_id FROM play_match_facts WHERE match_id = ?1').bind(matchId).first();
  } catch (e) {
    if (!missingTable(e)) throw e;
  }
  if (saved && saved.facts_json) {
    const prev = JSON.parse(saved.facts_json);
    const cmsChanged = prev.cmsKey !== cmsKey;
    const needsApi = env.API_FOOTBALL_KEY && prev.source !== 'api';
    const due = recentFixture(fx) && Date.now() - Date.parse(saved.updated_at || 0) > 6 * 3600000;
    if (!cmsChanged && !needsApi && !due) return prev;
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

  facts.cmsKey = cmsKey;
  if (detail) {
    const scorers = parseCmsScorers(detail.scorers).filter(g => !g.own);
    const assists = parseCmsScorers(detail.assists);
    scorers.forEach((goal, i) => { if (assists[i]) goal.assist = assists[i].name; });
    const subsOn = detail.subsOn && detail.subsOn.length ? detail.subsOn : (detail.bench || []).filter(name => scorers.some(g => samePlayer(g.name, name)) || assists.some(a => samePlayer(a.name, name)) || (detail.cards || []).some(c => samePlayer(String(c), name)));
    facts.lineup = [...(detail.lineup || []), ...subsOn];
    facts.townGoals = scorers;
    facts.events = parseCmsCards(detail.cards);
    facts.assistsKnown = Array.isArray(detail.assists);
    facts.cardsKnown = Array.isArray(detail.cards);
    facts.penaltiesKnown = detail.penalties === true || detail.penalties === false || (Array.isArray(detail.penalties) && detail.penalties.length > 0) || scorers.some(g => g.penalty);
    if (detail.penalties === true || (Array.isArray(detail.penalties) && detail.penalties.length)) facts.events.push({ type: 'Penalty', detail: 'Penalty' });
    facts.source = 'cms';
    if (!facts.assistsKnown) facts.gaps.push('CMS assists are not entered for this fixture.');
    if (!facts.cardsKnown) facts.gaps.push('CMS cards are not entered for this fixture.');
    if (!facts.penaltiesKnown) facts.gaps.push('CMS penalties are not entered for this fixture.');
    if (scorers.length !== facts.townScore) facts.gaps.push(`Listed Warrenpoint scorers (${scorers.length}) do not add up to Warrenpoint goals (${facts.townScore}).`);
  }

  const lookup = await fixtureIdFor(env, data, fx, helpers);
  const fixtureId = lookup.id;
  facts.fixtureId = fixtureId;
  facts.lookup = lookup.note;
  if (lookup.note) {
    facts.gaps.push(lookup.note);
    console.error('fixture id lookup', matchId, lookup.note);
  }
  if (fixtureId && env.API_FOOTBALL_KEY && helpers.askFootballApi) {
    try {
      const events = await cachedApi(env, `fx-events-${fixtureId}`, () => helpers.askFootballApi(env, `/fixtures/events?fixture=${fixtureId}`));
      const lines = await cachedApi(env, `fx-lineups-${fixtureId}`, () => helpers.askFootballApi(env, `/fixtures/lineups?fixture=${fixtureId}`));
      if (!(events && events.length) && !(lines && lines.length) && facts.source === 'cms') {
        facts.gaps.push('API-Football returned no events or line-ups for this fixture, so the CMS record was kept.');
      } else {
      const side = (lines || []).find(l => l.team && l.team.id === data.team);
      const start = ((side && side.startXI) || []).map(x => x.player && x.player.name).filter(Boolean);
      const cameOn = (events || []).filter(e => e.team && e.team.id === data.team && e.type === 'subst').map(e => e.assist && e.assist.name).filter(Boolean);
      facts.events = events || [];
      facts.lineup = start.concat(cameOn);
      facts.townGoals = (events || []).filter(e => e.team && e.team.id === data.team && e.type === 'Goal' && !/own goal/i.test(e.detail || '')).map(e => ({
        name: e.player && e.player.name, minute: e.time && e.time.elapsed, own: false, penalty: /penalty/i.test(e.detail || ''), assist: e.assist && e.assist.name,
      }));
      facts.assistsKnown = (events || []).some(e => e.assist && e.assist.name);
      facts.penaltiesKnown = true;
      facts.cardsKnown = (events || []).some(e => e.type === 'Card');
      facts.source = 'api';
      facts.gaps = facts.gaps.filter(g => !/CMS/.test(g));
      if (!facts.assistsKnown) facts.gaps.push('API-Football returned no assist names for this fixture.');
      if (!facts.cardsKnown) facts.gaps.push('API-Football returned no card events for this fixture.');
      if (facts.townGoals.length !== facts.townScore) facts.gaps.push(`API-Football scorers (${facts.townGoals.length}) do not add up to Warrenpoint goals (${facts.townScore}).`);
      }
    } catch (e) {
      facts.gaps.push('API-Football events could not be loaded: ' + String(e && e.message || e));
      console.error('fixture events lookup', matchId, String(e));
    }
  } else if (facts.source !== 'cms') {
    facts.gaps.push('No API-Football key or CMS match record, so only the final score can be used.');
  }
  facts.changed = true;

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
  const usable = (picks || []).filter(id => {
    const ev = cfg.bingoEvents.find(e => e.id === id);
    return ev && bingoCanVerify(ev.check, facts);
  });
  const hits = usable.filter(id => {
    const ev = cfg.bingoEvents.find(e => e.id === id);
    return bingoHappened(ev.check, facts);
  });
  return hits.length * cfg.bingoEventPoints + (usable.length === 3 && hits.length === 3 ? cfg.bingoAllBonus : 0);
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

async function resetMatchPoints(env, matchId) {
  try {
    await env.FANS.prepare('UPDATE scorer_picks SET points = NULL WHERE match_id = ?1').bind(matchId).run();
    await env.FANS.prepare('UPDATE bingo_picks SET points = NULL WHERE match_id = ?1').bind(matchId).run();
    await env.FANS.prepare('UPDATE fantasy_locks SET points = NULL WHERE match_id = ?1').bind(matchId).run();
  } catch (e) {
    if (!missingTable(e)) throw e;
  }
}

export async function scoreExtraGames(env, url, data, helpers, matchIdFn, findFixture, isFriendly) {
  const cfg = extraConfig(helpers.play);
  const squad = await helpers.readJson(env, url, '/content/squad.json') || { players: [] };
  await dropBackfilledFantasyLocks(env, data, matchIdFn);
  try {
    for (const fx of data.fixtures || []) {
      if (!FINISHED.includes(fx.status) || !recentFixture(fx) || isFriendly(fx)) continue;
      const id = matchIdFn(fx, data.team);
      const facts = await loadFacts(env, url, data, fx, helpers, id);
      if (facts.changed) await resetMatchPoints(env, id);
    }
  } catch (e) {
    if (!missingTable(e)) console.error('match facts refresh failed', String(e));
  }
  try {
    const scorers = (await env.FANS.prepare('SELECT player_id, match_id, player_name FROM scorer_picks WHERE points IS NULL').all()).results || [];
    for (const row of scorers) {
      const fx = findFixture(data, row.match_id);
      if (!fx || !FINISHED.includes(fx.status) || isFriendly(fx)) continue;
      const facts = await loadFacts(env, url, data, fx, helpers, row.match_id);
      if (facts.changed) await resetMatchPoints(env, row.match_id);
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

function londonKickMs(fx) {
  const stamp = `${fx.date}T${fx.time || '15:00'}:00`;
  let utc = Date.parse(stamp + 'Z');
  for (let i = 0; i < 3; i++) {
    const shown = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date(utc)).replace(' ', 'T');
    utc += Date.parse(stamp + 'Z') - Date.parse(shown + 'Z');
  }
  return utc;
}

export async function lockFantasySquads(env, matchId, fx) {
  if (!fx || FINISHED.includes(fx.status)) return;
  try {
    const squads = (await env.FANS.prepare('SELECT player_id, players_json, captain, updated_at FROM fantasy_squads').all()).results || [];
    const now = new Date().toISOString();
    const kick = londonKickMs(fx);
    for (const row of squads) {
      if (Date.parse(row.updated_at) > kick) continue;
      await env.FANS.prepare('INSERT OR IGNORE INTO fantasy_locks (player_id, match_id, players_json, captain, points, created_at) VALUES (?1, ?2, ?3, ?4, NULL, ?5)').bind(row.player_id, matchId, row.players_json, row.captain, now).run();
    }
  } catch (e) {
    if (!missingTable(e)) throw e;
  }
}

export async function dropBackfilledFantasyLocks(env, data, matchIdFn) {
  try {
    const locks = (await env.FANS.prepare('SELECT player_id, match_id, created_at FROM fantasy_locks').all()).results || [];
    for (const row of locks) {
      const fx = (data.fixtures || []).find(f => matchIdFn(f, data.team) === row.match_id);
      if (!fx || !FINISHED.includes(fx.status)) continue;
      const kick = londonKickMs(fx);
      if (Date.parse(row.created_at) > kick + 3 * 3600000) {
        await env.FANS.prepare('DELETE FROM fantasy_locks WHERE player_id = ?1 AND match_id = ?2').bind(row.player_id, row.match_id).run();
      }
    }
  } catch (e) {
    if (!missingTable(e)) throw e;
  }
}
