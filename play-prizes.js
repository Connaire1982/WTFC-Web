// Prize framework. PRIZES_ENABLED defaults off.
// Only skill games on the allow-list can ever be prize-eligible.
// NI Betting, Gaming, Lotteries and Amusements Order 1985 Art. 168: forecasting and chance games stay excluded.

export const PRIZE_ELIGIBLE_GAMES = Object.freeze(['puzzle', 'history']);
export const PRIZE_BLOCKED_GAMES = Object.freeze(['predict', 'predictor', 'scorer', 'fantasy', 'bingo', 'manager', 'motm']);

export function prizesEnabled(env) {
  const flag = String((env && env.PRIZES_ENABLED) || '').toLowerCase();
  return flag === '1' || flag === 'true' || flag === 'yes';
}

export function prizeEligible(game) {
  const id = String(game || '').toLowerCase();
  if (PRIZE_BLOCKED_GAMES.includes(id)) return false;
  return PRIZE_ELIGIBLE_GAMES.includes(id);
}

export function assertPrizeGame(game) {
  if (!prizeEligible(game)) {
    const err = new Error('This game cannot be prize-eligible.');
    err.code = 'PRIZE_GAME_BLOCKED';
    throw err;
  }
  return true;
}

export async function recordPrizeEntry(env, playerId, game, roundId) {
  if (!prizesEnabled(env)) return { ok: false, skipped: true };
  assertPrizeGame(game);
  await env.FANS.prepare(
    'INSERT INTO prize_entries (player_id, game, round_id, created_at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(player_id, game, round_id) DO NOTHING'
  ).bind(playerId, game, roundId, new Date().toISOString()).run();
  return { ok: true };
}
