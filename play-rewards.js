// Streak rewards for skill/participation streaks on non-forecast games only.
// Predictor and other forecast games never issue a discount.

export const STREAK_GAMES = Object.freeze(['puzzle', 'history']);

export const DEFAULT_MILESTONES = [
  { id: 'puzzle-streak-7', game: 'puzzle', days: 7, label: '7-day puzzle streak', percentOff: 10 },
];

export function rewardConfig(play) {
  const list = Array.isArray(play && play.streakRewards) && play.streakRewards.length ? play.streakRewards : DEFAULT_MILESTONES;
  return list.filter(m => m && STREAK_GAMES.includes(m.game)).map(m => ({
    id: String(m.id || `${m.game}-streak-${m.days}`).slice(0, 40),
    game: m.game,
    days: Math.max(1, Math.min(60, Number(m.days) || 7)),
    label: String(m.label || `${m.days}-day streak`).slice(0, 80),
    percentOff: Math.max(1, Math.min(15, Number(m.percentOff) || 10)),
  }));
}

// Streak discounts stay hidden until the club adds codes its shop accepts.
export function rewardsReady(play) {
  return ((play && play.shopDiscountPool) || []).some(c => c && String(c.code || '').trim());
}

export class HeldShopDiscountProvider {
  constructor(env) { this.env = env; this.name = 'held-pool'; }
  async issue(playerId, milestone) {
    const existing = await this.env.FANS.prepare('SELECT code FROM streak_rewards WHERE player_id = ?1 AND milestone_id = ?2').bind(playerId, milestone.id).first();
    if (existing) return { ok: true, already: true, code: existing.code };
    const row = await this.env.FANS.prepare('SELECT code, label, percent_off FROM shop_discount_pool WHERE used_by IS NULL ORDER BY code LIMIT 1').first();
    if (!row) return { ok: false, error: 'No shop discount codes are available yet. The club will add more in the CMS pool.' };
    const now = new Date().toISOString();
    const claimed = await this.env.FANS.prepare('UPDATE shop_discount_pool SET used_by = ?1, used_at = ?2 WHERE code = ?3 AND used_by IS NULL').bind(playerId, now, row.code).run();
    if (!claimed || (claimed.meta && claimed.meta.changes === 0)) return { ok: false, error: 'That code was just taken. Please try again.' };
    await this.env.FANS.prepare('INSERT INTO streak_rewards (player_id, milestone_id, code, issued_at) VALUES (?1, ?2, ?3, ?4)').bind(playerId, milestone.id, row.code, now).run();
    return { ok: true, already: false, code: row.code, label: row.label, percentOff: row.percent_off };
  }
}

export function createShopDiscountProvider(env) {
  return new HeldShopDiscountProvider(env);
}

export async function seedPoolFromCms(env, play) {
  const pool = Array.isArray(play && play.shopDiscountPool) ? play.shopDiscountPool : [];
  for (const item of pool) {
    const code = String(item && item.code || '').trim().slice(0, 40);
    if (!code) continue;
    const percent = Math.max(1, Math.min(15, Number(item.percentOff) || 10));
    await env.FANS.prepare(
      'INSERT INTO shop_discount_pool (code, label, percent_off, used_by, used_at) VALUES (?1, ?2, ?3, NULL, NULL) ON CONFLICT(code) DO NOTHING'
    ).bind(code, String(item.label || `${percent}% off club shop`).slice(0, 80), percent).run();
  }
}

async function puzzleStreak(env, playerId) {
  const row = await env.FANS.prepare('SELECT streak FROM puzzle_results WHERE player_id = ?1 ORDER BY puzzle_date DESC LIMIT 1').bind(playerId).first();
  return row ? Number(row.streak) || 0 : 0;
}

async function historyStreak(env, playerId) {
  const rows = (await env.FANS.prepare('SELECT round_id FROM history_quiz_results WHERE player_id = ?1 ORDER BY round_id DESC').bind(playerId).all()).results || [];
  return rows.length;
}

export async function issueEligibleRewards(env, playerId, play, provider) {
  if (!rewardsReady(play)) return [];
  await seedPoolFromCms(env, play);
  const shop = provider || createShopDiscountProvider(env);
  const issued = [];
  for (const milestone of rewardConfig(play)) {
    const streak = milestone.game === 'history' ? await historyStreak(env, playerId) : await puzzleStreak(env, playerId);
    if (streak < milestone.days) continue;
    const result = await shop.issue(playerId, milestone);
    issued.push({ milestone, ...result });
  }
  return issued;
}

export async function playerRewards(env, playerId) {
  try {
    return (await env.FANS.prepare('SELECT milestone_id, code, issued_at FROM streak_rewards WHERE player_id = ?1 ORDER BY issued_at DESC').bind(playerId).all()).results || [];
  } catch (e) {
    if (/no such table|D1_ERROR/i.test(String(e && e.message || e))) return [];
    throw e;
  }
}
