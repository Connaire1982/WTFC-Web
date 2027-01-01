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

const PLAY_API_BUDGET = 20;
const EMPTY_TTL = 6 * 3600;
const API_RETRY_MS = 6 * 3600000;
const API_STOP_MS = 7 * 86400000;

function londonDay() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text)));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

function scorerLabel(row) {
  if (row && typeof row === 'object') {
    const name = row.player || row.name || '';
    const minute = row.minute != null && row.minute !== '' ? ` ${row.minute}'` : '';
    return `${name}${minute}`.trim();
  }
  return String(row || '');
}

export function formatScorers(list) {
  return (list || []).map(scorerLabel).filter(Boolean);
}

function parseCmsScorers(list) {
  return (list || []).map(s => {
    if (s && typeof s === 'object') {
      const name = String(s.player || s.name || '').trim();
      return { name, minute: Number(s.minute) || 0, own: !!s.own || /own/i.test(name), penalty: !!s.penalty || /pen/i.test(String(s.note || '')) };
    }
    const text = String(s);
    const m = text.match(/^(.*?)\s+(\d+)/);
    return m ? { name: m[1].trim(), minute: Number(m[2]), own: /own/i.test(text), penalty: /pen/i.test(text) } : { name: text, minute: 0, own: false, penalty: false };
  }).filter(g => g.name);
}

function cacheEmpty(value) {
  return value == null || (Array.isArray(value) && !value.length);
}

async function readCache(env, key) {
  if (env.SCORES) {
    try {
      const hit = await env.SCORES.get(key, { type: 'json' });
      if (hit && hit.expires > Date.now()) return hit;
    } catch (e) {}
  }
  if (env.FANS) {
    try {
      const row = await env.FANS.prepare('SELECT payload, expires_at FROM play_api_cache WHERE cache_key = ?1').bind(key).first();
      if (row && Date.parse(row.expires_at) > Date.now()) return { value: JSON.parse(row.payload), expires: Date.parse(row.expires_at), empty: cacheEmpty(JSON.parse(row.payload)) };
    } catch (e) {
      if (!missingTable(e)) console.error('api cache read failed', String(e));
    }
  }
  return null;
}

async function writeCache(env, key, value, ttlSeconds) {
  const expires = Date.now() + ttlSeconds * 1000;
  const packed = { value, expires, empty: cacheEmpty(value) };
  if (env.SCORES) {
    try { await env.SCORES.put(key, JSON.stringify(packed), { expirationTtl: Math.max(60, ttlSeconds) }); } catch (e) {}
  }
  if (env.FANS) {
    try {
      await env.FANS.prepare('INSERT INTO play_api_cache (cache_key, payload, expires_at) VALUES (?1, ?2, ?3) ON CONFLICT(cache_key) DO UPDATE SET payload = ?2, expires_at = ?3').bind(key, JSON.stringify(value), new Date(expires).toISOString()).run();
    } catch (e) {
      if (!missingTable(e)) console.error('api cache write failed', String(e));
    }
  }
}

async function budgetState(env) {
  const day = londonDay();
  if (!env.FANS) return { day, used: 0, backoffUntil: 0, failures: 0 };
  try {
    const row = await env.FANS.prepare('SELECT used, backoff_until, failures FROM play_api_budget WHERE day = ?1').bind(day).first();
    return { day, used: Number(row && row.used) || 0, backoffUntil: Date.parse(row && row.backoff_until || 0) || 0, failures: Number(row && row.failures) || 0 };
  } catch (e) {
    if (!missingTable(e)) console.error('api budget read failed', String(e));
    return { day, used: 0, backoffUntil: 0, failures: 0 };
  }
}

async function saveBudget(env, state) {
  if (!env.FANS) return;
  try {
    await env.FANS.prepare('INSERT INTO play_api_budget (day, used, backoff_until, failures) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(day) DO UPDATE SET used = ?2, backoff_until = ?3, failures = ?4').bind(state.day, state.used, state.backoffUntil ? new Date(state.backoffUntil).toISOString() : null, state.failures).run();
  } catch (e) {
    if (!missingTable(e)) console.error('api budget write failed', String(e));
  }
}

async function takeBudget(env) {
  const state = await budgetState(env);
  if (state.backoffUntil > Date.now()) return { ok: false, reason: 'API-Football is in backoff after a rate-limit error.' };
  if (state.used >= PLAY_API_BUDGET) return { ok: false, reason: `Play It API-Football budget of ${PLAY_API_BUDGET} requests is used up for today.` };
  state.used += 1;
  await saveBudget(env, state);
  return { ok: true, state };
}

async function noteApiFailure(env, err) {
  const state = await budgetState(env);
  const limited = /429|rate.?limit|too many/i.test(String(err && err.message || err));
  if (limited) {
    state.failures += 1;
    const wait = Math.min(6 * 3600000, 60000 * (2 ** Math.min(state.failures, 6)));
    state.backoffUntil = Date.now() + wait;
    await saveBudget(env, state);
    console.error('API-Football rate limited, backing off', wait, String(err));
  }
}

async function askPlayApi(env, helpers, path) {
  try {
    const gate = await takeBudget(env);
    if (!gate.ok) throw new Error(gate.reason);
    try {
      return await helpers.askFootballApi(env, path);
    } catch (e) {
      await noteApiFailure(env, e);
      throw e;
    }
  } catch (e) {
    if (helpers.apiErrors) helpers.apiErrors.push(String(e && e.message || e));
    throw e;
  }
}

async function cachedApi(env, helpers, key, path) {
  const hit = await readCache(env, key);
  if (hit) return hit.value;
  const value = await askPlayApi(env, helpers, path);
  await writeCache(env, key, value, cacheEmpty(value) ? EMPTY_TTL : 7 * 86400);
  return value;
}

async function fixtureIdFor(env, data, fx, helpers, savedId) {
  if (fx.id) return { id: fx.id, note: '' };
  if (savedId) return { id: savedId, note: '' };
  if (!env.API_FOOTBALL_KEY) return { id: null, note: 'No API_FOOTBALL_KEY, so the API-Football fixture id was not looked up.' };
  if (!helpers.askFootballApi) return { id: null, note: 'API-Football helper is missing, so the fixture id was not looked up.' };
  try {
    const list = await cachedApi(env, helpers, `fx-date-${data.team}-${data.season}-${fx.date}`, `/fixtures?team=${data.team}&season=${data.season}&date=${fx.date}`);
    if (!list || !list.length) return { id: null, note: `API-Football returned no fixtures for ${fx.date}.` };
    const found = list.find(f => f.teams && f.teams.home && f.teams.away && f.teams.home.id === fx.home.id && f.teams.away.id === fx.away.id);
    if (!found || !found.fixture || !found.fixture.id) return { id: null, note: `API-Football returned ${list.length} fixture(s) on ${fx.date}, but none matched team ids ${fx.home.id} and ${fx.away.id}.` };
    fx.id = found.fixture.id;
    return { id: found.fixture.id, note: '' };
  } catch (e) {
    return { id: null, note: 'API-Football fixture lookup failed: ' + String(e && e.message || e) };
  }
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

export function bingoCanVerify(check, facts) {
  if (['cleanSheet', 'bothScore', 'townScore', 'twoGoals'].includes(check)) return true;
  if (check === 'earlyGoal') return !!(facts && (facts.source === 'api' || (facts.townGoals || []).some(g => g.minute)));
  if (check === 'penalty') return !!(facts && facts.penaltiesKnown);
  return false;
}

function applyCms(facts, detail) {
  if (!detail) return facts;
  const scorers = parseCmsScorers(detail.scorers).filter(g => !g.own);
  const assists = parseCmsScorers(detail.assists);
  scorers.forEach((goal, i) => { if (assists[i]) goal.assist = assists[i].name; });
  const cardNames = (detail.cards || []).map(c => c && typeof c === 'object' ? (c.player || c.name || '') : String(c));
  const subsOn = detail.subsOn && detail.subsOn.length ? detail.subsOn : (detail.bench || []).filter(name => scorers.some(g => samePlayer(g.name, name)) || assists.some(a => samePlayer(a.name, name)) || cardNames.some(c => samePlayer(c, name)));
  facts.lineup = [...(detail.lineup || []), ...subsOn];
  facts.townGoals = scorers;
  facts.events = parseCmsCards((detail.cards || []).map(c => c && typeof c === 'object' ? `${c.player || c.name || ''} ${c.card || c.type || 'yellow'} ${c.minute || ''}` : c));
  facts.assistsKnown = Array.isArray(detail.assists);
  facts.cardsKnown = Array.isArray(detail.cards);
  facts.penaltiesKnown = detail.penalties === true || detail.penalties === false || (Array.isArray(detail.penalties) && detail.penalties.length > 0) || scorers.some(g => g.penalty);
  if (detail.penalties === true || (Array.isArray(detail.penalties) && detail.penalties.length)) facts.events.push({ type: 'Penalty', detail: 'Penalty' });
  facts.source = 'cms';
  if (!facts.assistsKnown) facts.gaps.push('CMS assists are not entered for this fixture.');
  if (!facts.cardsKnown) facts.gaps.push('CMS cards are not entered for this fixture.');
  if (!facts.penaltiesKnown) facts.gaps.push('CMS penalties are not entered for this fixture.');
  if (scorers.length !== facts.townScore) facts.gaps.push(`Listed Warrenpoint scorers (${scorers.length}) do not add up to Warrenpoint goals (${facts.townScore}).`);
  if (!(detail.lineup || []).length) facts.gaps.push('CMS starting XI is missing for this fixture.');
  return facts;
}

function blankFacts(fx, teamId) {
  const home = fx.home.id === teamId;
  return {
    townGoals: [],
    opponentGoals: home ? Number(fx.ga) || 0 : Number(fx.gh) || 0,
    townScore: home ? Number(fx.gh) || 0 : Number(fx.ga) || 0,
    events: [],
    lineup: [],
    assistsKnown: false,
    penaltiesKnown: false,
    cardsKnown: false,
    source: 'none',
    gaps: [],
  };
}

async function readSavedFacts(env, matchId) {
  try {
    return await env.FANS.prepare('SELECT facts_json, source, updated_at, fixture_id FROM play_match_facts WHERE match_id = ?1').bind(matchId).first();
  } catch (e) {
    if (!missingTable(e)) throw e;
    return null;
  }
}

async function saveFacts(env, matchId, fixtureId, facts) {
  try {
    await env.FANS.prepare('INSERT INTO play_match_facts (match_id, fixture_id, facts_json, source, updated_at) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(match_id) DO UPDATE SET fixture_id = ?2, facts_json = ?3, source = ?4, updated_at = ?5').bind(matchId, fixtureId || null, JSON.stringify(facts), facts.source, new Date().toISOString()).run();
  } catch (e) {
    if (!missingTable(e)) console.error('match facts save failed', String(e));
  }
}

export async function loadFacts(env, url, data, fx, helpers, matchId) {
  const cms = await helpers.readJson(env, url, '/content/matches.json') || { matches: [] };
  const detail = cmsDetail(cms, fx, data.team);
  const hash = await sha256(JSON.stringify({ cms: detail || null, gh: fx.gh, ga: fx.ga, status: fx.status }));
  const saved = await readSavedFacts(env, matchId);
  if (saved && saved.facts_json) {
    const prev = JSON.parse(saved.facts_json);
    if (prev.hash === hash) {
      if (!saved.fixture_id && (prev.fixtureId || fx.id)) {
        await saveFacts(env, matchId, prev.fixtureId || fx.id, prev);
      }
      prev.changed = false;
      return prev;
    }
  }

  const facts = blankFacts(fx, data.team);
  facts.hash = hash;
  facts.cmsKey = JSON.stringify(detail || {});
  applyCms(facts, detail);
  if (facts.source !== 'cms') facts.gaps.push('No CMS match record, so only the final score can be used.');
  facts.fixtureId = (saved && saved.fixture_id) || fx.id || (saved && saved.facts_json && JSON.parse(saved.facts_json).fixtureId) || null;
  facts.apiCheckedAt = saved && saved.facts_json ? JSON.parse(saved.facts_json).apiCheckedAt || null : null;
  if (saved && saved.facts_json) {
    const previous = storedApiResult(JSON.parse(saved.facts_json));
    if (previous) facts.apiResult = previous;
  }
  facts.changed = true;
  await saveFacts(env, matchId, facts.fixtureId, facts);
  return facts;
}

function fixtureAgeMs(fx) {
  const then = Date.parse(fx.date + 'T12:00:00Z');
  return Number.isFinite(then) ? Date.now() - then : Infinity;
}

const API_FAILURES = ['rate_limited', 'budget_exhausted', 'error', 'unavailable'];

function classifyApiError(message) {
  const text = String(message || '');
  const status = /429|rate.?limit|too many/i.test(text) ? 'rate_limited'
    : /budget of .* is used up/i.test(text) ? 'budget_exhausted' : 'error';
  return { status, message: text };
}

// Include results recorded by deployments before structured refresh status existed.
function storedApiResult(facts) {
  if (facts.apiResult) return facts.apiResult;
  if (!facts.apiCheckedAt) return null;
  const gaps = (facts.gaps || []).filter(g => /API-Football|API_FOOTBALL_KEY|CMS match record kept as the main source/.test(g));
  const last = gaps[gaps.length - 1] || '';
  if (/API-Football (events could not be loaded|fixture lookup failed):/.test(last)) return classifyApiError(last);
  if (/API-Football returned no events or line-ups/.test(last)) return { status: 'empty', message: last };
  if (facts.source === 'api' || /CMS match record kept/.test(last)) return { status: 'updated', message: last || 'API-Football data loaded.' };
  return { status: 'unavailable', message: last || 'Previous API-Football refresh result is unknown.' };
}

async function applyApiFacts(env, data, fx, helpers, facts, matchId) {
  const eligible = FINISHED.includes(fx.status) && fixtureAgeMs(fx) <= API_STOP_MS
    && !(facts.apiCheckedAt && Date.now() - Date.parse(facts.apiCheckedAt) < API_RETRY_MS);
  const previousErrors = helpers.apiErrors ? helpers.apiErrors.length : 0;
  const result = await loadApiFacts(env, data, fx, helpers, facts, matchId);
  if (!eligible) return result;
  const errors = helpers.apiErrors ? helpers.apiErrors.slice(previousErrors) : [];
  let outcome;
  if (errors.length) {
    outcome = classifyApiError(errors[errors.length - 1]);
  } else if (!result.fixtureId || !env.API_FOOTBALL_KEY || !helpers.askFootballApi) {
    outcome = { status: 'unavailable', message: result.lookup || (!env.API_FOOTBALL_KEY ? 'No API_FOOTBALL_KEY, so API-Football was not checked.' : 'API-Football is unavailable for this fixture.') };
  } else if (result.lastApiEmpty) {
    outcome = { status: 'empty', message: 'API-Football returned no events or line-ups for this fixture.' };
  } else {
    outcome = { status: 'updated', message: 'API-Football data loaded.' };
  }
  outcome.checkedAt = result.apiCheckedAt;
  if (outcome.status === 'rate_limited') {
    const budget = await budgetState(env);
    outcome.retryAfter = budget.backoffUntil > Date.now() ? new Date(budget.backoffUntil).toISOString() : null;
  }
  result.apiResult = outcome;
  return result;
}

async function loadApiFacts(env, data, fx, helpers, facts, matchId) {
  if (!FINISHED.includes(fx.status)) return facts;
  if (fixtureAgeMs(fx) > API_STOP_MS) {
    facts.gaps = (facts.gaps || []).filter(g => !/API-Football/.test(g));
    facts.gaps.push('API-Football is no longer checked for this fixture after 7 days. CMS is the source.');
    return facts;
  }
  if (facts.apiCheckedAt && Date.now() - Date.parse(facts.apiCheckedAt) < API_RETRY_MS) return facts;
  facts.lastApiEmpty = false;
  const lookup = await fixtureIdFor(env, data, fx, helpers, facts.fixtureId);
  facts.fixtureId = lookup.id;
  facts.lookup = lookup.note;
  facts.apiCheckedAt = new Date().toISOString();
  if (lookup.note) {
    facts.gaps.push(lookup.note);
    console.error('fixture id lookup', matchId, lookup.note);
  }
  if (!lookup.id || !env.API_FOOTBALL_KEY || !helpers.askFootballApi) return facts;
  try {
    const events = await cachedApi(env, helpers, `fx-events-${lookup.id}`, `/fixtures/events?fixture=${lookup.id}`);
    const lines = await cachedApi(env, helpers, `fx-lineups-${lookup.id}`, `/fixtures/lineups?fixture=${lookup.id}`);
    if (!(events && events.length) && !(lines && lines.length)) {
      facts.gaps.push('API-Football returned no events or line-ups for this fixture, so the CMS record was kept.');
      facts.lastApiEmpty = true;
      console.error('empty API-Football events and line-ups', matchId, lookup.id);
      return facts;
    }
    if (facts.source === 'cms' && (facts.townGoals || []).length && (facts.lineup || []).length) {
      facts.gaps.push('CMS match record kept as the main source for scorers, assists, cards and line-ups.');
      return facts;
    }
    const side = (lines || []).find(l => l.team && l.team.id === data.team);
    const start = ((side && side.startXI) || []).map(x => x.player && x.player.name).filter(Boolean);
    const cameOn = (events || []).filter(e => e.team && e.team.id === data.team && e.type === 'subst').map(e => e.assist && e.assist.name).filter(Boolean);
    if (!(facts.lineup || []).length) facts.lineup = start.concat(cameOn);
    if (!(facts.townGoals || []).length) {
      facts.townGoals = (events || []).filter(e => e.team && e.team.id === data.team && e.type === 'Goal' && !/own goal/i.test(e.detail || '')).map(e => ({
        name: e.player && e.player.name, minute: e.time && e.time.elapsed, own: false, penalty: /penalty/i.test(e.detail || ''), assist: e.assist && e.assist.name,
      }));
    }
    if (!facts.cardsKnown) {
      facts.events = events || [];
      facts.cardsKnown = (events || []).some(e => e.type === 'Card');
    }
    facts.assistsKnown = facts.assistsKnown || (events || []).some(e => e.assist && e.assist.name);
    facts.penaltiesKnown = facts.penaltiesKnown || (events || []).some(e => /penalty/i.test(e.detail || ''));
    if (facts.source !== 'cms') facts.source = 'api';
    if (facts.townGoals.length !== facts.townScore) facts.gaps.push(`Listed Warrenpoint scorers (${facts.townGoals.length}) do not add up to Warrenpoint goals (${facts.townScore}).`);
  } catch (e) {
    facts.gaps.push('API-Football events could not be loaded: ' + String(e && e.message || e));
    console.error('fixture events lookup', matchId, String(e));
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

async function recomputeMatch(env, matchId, facts, cfg, squad) {
  const scorers = (await env.FANS.prepare('SELECT player_id, player_name FROM scorer_picks WHERE match_id = ?1').bind(matchId).all()).results || [];
  const bingos = (await env.FANS.prepare('SELECT player_id, events_json FROM bingo_picks WHERE match_id = ?1').bind(matchId).all()).results || [];
  const locks = (await env.FANS.prepare('SELECT player_id, players_json, captain FROM fantasy_locks WHERE match_id = ?1').bind(matchId).all()).results || [];
  const motm = await motmWinner(env, matchId);
  const stmts = [];
  for (const row of scorers) {
    const pts = facts.source === 'none' && !(facts.townGoals || []).length ? null : scorerPoints(row.player_name, facts, cfg);
    stmts.push(env.FANS.prepare('UPDATE scorer_picks SET points = ?1 WHERE player_id = ?2 AND match_id = ?3').bind(pts, row.player_id, matchId));
  }
  for (const row of bingos) {
    let picks = [];
    try { picks = JSON.parse(row.events_json); } catch (e) { picks = []; }
    stmts.push(env.FANS.prepare('UPDATE bingo_picks SET points = ?1 WHERE player_id = ?2 AND match_id = ?3').bind(bingoPoints(picks, facts, cfg), row.player_id, matchId));
  }
  for (const row of locks) {
    const pts = fantasyPoints({ players: JSON.parse(row.players_json || '[]'), captain: row.captain }, facts, squad, cfg, motm);
    stmts.push(env.FANS.prepare('UPDATE fantasy_locks SET points = ?1 WHERE player_id = ?2 AND match_id = ?3').bind(pts, row.player_id, matchId));
  }
  if (stmts.length) await env.FANS.batch(stmts);
}

async function matchNeedsScore(env, matchId) {
  const row = await env.FANS.prepare(`SELECT
    (SELECT COUNT(*) FROM scorer_picks WHERE match_id = ?1 AND points IS NULL) +
    (SELECT COUNT(*) FROM bingo_picks WHERE match_id = ?1 AND points IS NULL) +
    (SELECT COUNT(*) FROM fantasy_locks WHERE match_id = ?1 AND points IS NULL) AS n`).bind(matchId).first();
  return Number(row && row.n) > 0;
}

export async function scoreExtraGames(env, url, data, helpers, matchIdFn, findFixture, isFriendly) {
  const cfg = extraConfig(helpers.play);
  const squad = await helpers.readJson(env, url, '/content/squad.json') || { players: [] };
  if (!helpers._cmsMatches) helpers._cmsMatches = await helpers.readJson(env, url, '/content/matches.json') || { matches: [] };
  const cachedHelpers = {
    ...helpers,
    readJson: async (e, u, path) => path === '/content/matches.json' ? helpers._cmsMatches : helpers.readJson(e, u, path),
  };
  await dropBackfilledFantasyLocks(env, data, matchIdFn);
  try {
    for (const fx of data.fixtures || []) {
      if (!FINISHED.includes(fx.status) || isFriendly(fx)) continue;
      const id = matchIdFn(fx, data.team);
      const facts = await loadFacts(env, url, data, fx, cachedHelpers, id);
      if (facts.changed || await matchNeedsScore(env, id)) {
        await recomputeMatch(env, id, facts, cfg, squad);
        try {
          const { creditScoredPlayers } = await import('./play-loyalty.js');
          await creditScoredPlayers(env, helpers.play, 'scorer', id);
          await creditScoredPlayers(env, helpers.play, 'fantasy', id);
          await creditScoredPlayers(env, helpers.play, 'bingo', id);
        } catch (e) {
          if (!missingTable(e)) console.error('wallet credit after extra games failed', String(e));
        }
      }
    }
  } catch (e) {
    if (!missingTable(e)) console.error('match facts refresh failed', String(e));
  }
}

async function takeRefreshLock(env) {
  if (!env.FANS) return true;
  const now = new Date().toISOString();
  const until = new Date(Date.now() + 10 * 60000).toISOString();
  try {
    await env.FANS.prepare('INSERT INTO play_api_lock (lock_id, locked_until) VALUES (?1, ?2) ON CONFLICT(lock_id) DO UPDATE SET locked_until = ?2 WHERE play_api_lock.locked_until < ?3').bind('play-facts', until, now).run();
    const row = await env.FANS.prepare('SELECT locked_until FROM play_api_lock WHERE lock_id = ?1').bind('play-facts').first();
    return row && row.locked_until === until;
  } catch (e) {
    if (!missingTable(e)) console.error('refresh lock failed', String(e));
    return true;
  }
}

async function clearRefreshLock(env) {
  if (!env.FANS) return;
  try { await env.FANS.prepare('UPDATE play_api_lock SET locked_until = ?1 WHERE lock_id = ?2').bind(new Date().toISOString(), 'play-facts').run(); } catch (e) {}
}

export async function refreshPlayMatchData(env, helpers) {
  if (!(await takeRefreshLock(env))) return { ok: false, reason: 'A Play It refresh is already running.' };
  const url = helpers.url || new URL('https://preview.invalid/');
  try {
    let data = null;
    if (helpers.readJson) {
      const file = await helpers.readJson(env, url, '/data/football.json');
      if (file && Array.isArray(file.fixtures)) data = file;
    }
    if (!data) data = (helpers.football && await helpers.football(env, url)) || { fixtures: [], team: 5355, season: 2026 };
    const play = helpers.play || await helpers.readJson(env, url, '/content/play.json') || {};
    helpers = { ...helpers, play, apiErrors: [] };
    const cfg = extraConfig(play);
    const squad = await helpers.readJson(env, url, '/content/squad.json') || { players: [] };
    let checked = 0;
    const fixtures = [];
    const initialBudget = await budgetState(env);
    for (const fx of data.fixtures || []) {
      if (!FINISHED.includes(fx.status)) continue;
      if (fixtureAgeMs(fx) > API_STOP_MS) continue;
      const id = `${fx.date}-${String((fx.home.id === data.team ? fx.away.name : fx.home.name) || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
      let facts = await loadFacts(env, url, data, fx, helpers, id);
      const before = JSON.stringify({ fixtureId: facts.fixtureId, source: facts.source, goals: facts.townGoals, lineup: facts.lineup });
      const skipped = !!(facts.apiCheckedAt && Date.now() - Date.parse(facts.apiCheckedAt) < API_RETRY_MS);
      facts = await applyApiFacts(env, data, fx, helpers, facts, id);
      const outcome = storedApiResult(facts) || { status: 'unavailable', message: 'No API-Football result was recorded.' };
      const effective = outcome.status;
      const nextCheck = facts.apiCheckedAt ? new Date(Date.parse(facts.apiCheckedAt) + API_RETRY_MS).toISOString() : null;
      const fixture = {
        id, fixtureId: facts.fixtureId || null,
        status: skipped ? 'skipped' : effective,
        message: skipped ? 'Not checked again yet. Previous refresh: ' + (outcome.message || effective) : (outcome.message || ''),
        rateLimited: effective === 'rate_limited',
        retryAfter: skipped ? nextCheck : (API_FAILURES.includes(effective) ? nextCheck : null),
        checkedAt: facts.apiCheckedAt || null,
        source: facts.source,
      };
      if (skipped) fixture.previousStatus = effective;
      fixtures.push(fixture);
      const after = JSON.stringify({ fixtureId: facts.fixtureId, source: facts.source, goals: facts.townGoals, lineup: facts.lineup });
      facts.changed = before !== after || facts.changed;
      await saveFacts(env, id, facts.fixtureId, facts);
      if (facts.changed) await recomputeMatch(env, id, facts, cfg, squad);
      checked += 1;
    }
    const budget = await budgetState(env);
    const backoff = budget.backoffUntil > Date.now() ? new Date(budget.backoffUntil).toISOString() : null;
    for (const f of fixtures) {
      if (f.rateLimited && backoff && (!f.retryAfter || backoff > f.retryAfter)) f.retryAfter = backoff;
    }
    const failed = fixtures.filter(f => API_FAILURES.includes(f.previousStatus || f.status));
    const rateLimited = failed.some(f => f.rateLimited);
    const retries = failed.map(f => f.retryAfter).filter(t => t && Date.parse(t) > Date.now()).sort();
    const result = {
      ok: failed.length === 0,
      checked,
      rateLimited,
      retryAfter: retries.length ? retries[retries.length - 1] : null,
      backoffUntil: backoff,
      requestsUsed: initialBudget.day === budget.day ? Math.max(0, budget.used - initialBudget.used) : budget.used,
      fixtures,
    };
    if (failed.length) result.reason = rateLimited
      ? 'API-Football rate limited the refresh. Some fixtures have not been refreshed successfully.'
      : 'Some fixtures could not be refreshed from API-Football.';
    return result;
  } finally {
    await clearRefreshLock(env);
  }
}

export async function playRefreshStatus(env) {
  const out = { fixtures: [], budget: null };
  if (!env.FANS) return out;
  try {
    const budget = await budgetState(env);
    const backoff = budget.backoffUntil > Date.now() ? new Date(budget.backoffUntil).toISOString() : null;
    out.budget = { used: budget.used, limit: PLAY_API_BUDGET, backoffUntil: backoff };
    const rows = await env.FANS.prepare('SELECT match_id, fixture_id, facts_json, source FROM play_match_facts ORDER BY match_id DESC').all();
    for (const row of rows.results || []) {
      if (fixtureAgeMs({ date: String(row.match_id).slice(0, 10) }) > API_STOP_MS) continue;
      let facts;
      try { facts = JSON.parse(row.facts_json); } catch (e) { continue; }
      const result = storedApiResult(facts);
      if (!result) continue;
      const checkedAt = result.checkedAt || facts.apiCheckedAt || null;
      const next = Math.max(
        checkedAt ? Date.parse(checkedAt) + API_RETRY_MS : 0,
        result.status === 'rate_limited' ? budget.backoffUntil : 0
      );
      out.fixtures.push({
        id: row.match_id, status: result.status, message: result.message || '',
        checkedAt, retryAfter: next > Date.now() ? new Date(next).toISOString() : null,
      });
    }
  } catch (e) {
    if (!missingTable(e)) throw e;
    out.unavailable = true;
  }
  return out;
}

export async function matchDataWarnings(env, url, data, helpers) {
  const cms = await helpers.readJson(env, url, '/content/matches.json') || { matches: [] };
  const warnings = [];
  for (const fx of data.fixtures || []) {
    if (!FINISHED.includes(fx.status)) continue;
    const home = fx.home.id === data.team;
    const opp = home ? fx.away.name : fx.home.name;
    const townScore = home ? Number(fx.gh) || 0 : Number(fx.ga) || 0;
    const detail = cmsDetail(cms, fx, data.team);
    const id = `${fx.date}-${String(opp || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
    if (!detail) {
      warnings.push({ id, date: fx.date, opponent: opp, issue: 'No CMS match record.' });
      continue;
    }
    const scorers = parseCmsScorers(detail.scorers).filter(g => !g.own);
    if (scorers.length !== townScore) warnings.push({ id, date: fx.date, opponent: opp, issue: `Listed Warrenpoint scorers (${scorers.length}) do not add up to Warrenpoint goals (${townScore}).` });
    if (!(detail.lineup || []).length) warnings.push({ id, date: fx.date, opponent: opp, issue: 'Starting XI is missing.' });
  }
  return warnings;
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
