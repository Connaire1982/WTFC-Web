// Extra Play It fan APIs: wallet, history quiz, check-in, rewards, prizes flag.

import { walletView, recordShare, creditWallet } from './play-loyalty.js';
import { currentRound, historyReady, publicRound, gradeHistory } from './play-history.js';
import { checkinConfig, cmsMatch, ensureCheckinCode, inCheckinWindow, passport, stampCheckin } from './play-checkin.js';
import { statsKeyOk } from './play-stats.js';
import { issueEligibleRewards, rewardsReady, playerRewards, rewardConfig } from './play-rewards.js';
import { prizesEnabled, prizeEligible, recordPrizeEntry } from './play-prizes.js';
import { beatPredictor, beatPuzzle, challengeFor, publicChallenge, recordChallengePlay } from './play-sponsor.js';
import { qrSvg } from './play-qr.js';

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const line = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max);

function html(status, body) {
  return new Response(body, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

function ddmmyyyy(iso) {
  const [y, m, d] = String(iso || '').slice(0, 10).split('-');
  return d && m && y ? `${d}-${m}-${y}` : '';
}

export async function fansApi(request, env, url, ctx) {
  const path = url.pathname.replace(/\/$/, '') || '/';
  const { play, football, player, helpers } = ctx;

  if (path === '/api/play/wallet' && request.method === 'GET') {
    if (!player) return json(200, { ok: true, points: 0, badges: [], ledger: [] });
    const view = await walletView(env, player.id, play);
    const rewards = await issueEligibleRewards(env, player.id, play);
    return json(200, { ok: true, ...view, rewards: await playerRewards(env, player.id), issued: rewards, prizesEnabled: prizesEnabled(env) });
  }

  if (path === '/api/play/history') {
    if (!historyReady(play)) return json(404, { ok: false, error: 'The History quiz is not open yet.' });
    const round = currentRound(play);
    if (request.method === 'GET') {
      let saved = null;
      if (player) {
        try {
          saved = await env.FANS.prepare('SELECT score, total, answers_json FROM history_quiz_results WHERE player_id = ?1 AND round_id = ?2').bind(player.id, round.roundId).first();
        } catch (e) {}
      }
      return json(200, {
        ok: true,
        round: publicRound(round),
        saved: saved ? { score: saved.score, total: saved.total } : null,
        points: Number(play.historyQuizPoints) || 1,
        prizesEnabled: prizesEnabled(env) && prizeEligible('history'),
      });
    }
    if (request.method !== 'POST') return json(405, { ok: false });
    const body = ctx.body || {};
    if (!player) return json(400, { ok: false, error: 'Play It storage is not ready yet.' });
    const existing = await env.FANS.prepare('SELECT score, total FROM history_quiz_results WHERE player_id = ?1 AND round_id = ?2').bind(player.id, round.roundId).first();
    if (existing) return json(200, { ok: true, already: true, score: existing.score, total: existing.total });
    const graded = gradeHistory(round, body.answers || {});
    await env.FANS.prepare(
      'INSERT INTO history_quiz_results (player_id, round_id, score, total, answers_json, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)'
    ).bind(player.id, round.roundId, graded.score, graded.total, JSON.stringify(body.answers || {}), new Date().toISOString()).run();
    await creditWallet(env, player.id, play, { source: 'history', roundId: round.roundId, score: graded.score });
    if (prizesEnabled(env)) await recordPrizeEntry(env, player.id, 'history', round.roundId);
    return json(200, { ok: true, ...graded });
  }

  if (path === '/api/play/checkin') {
    const matchId = line(url.searchParams.get('match') || (ctx.body && ctx.body.match) || '', 80);
    const token = line(url.searchParams.get('code') || (ctx.body && ctx.body.code) || '', 80);
    const fx = ctx.findFixture(football, matchId);
    const cfg = checkinConfig(play);
    if (request.method === 'GET') {
      const cms = fx ? cmsMatch(cfg, matchId, fx) : null;
      return json(200, {
        ok: true,
        match: fx ? ctx.publicMatch(fx) : null,
        home: !!(fx && fx.home.id === football.team),
        friendly: fx ? ctx.isFriendly(fx) : false,
        windowOpen: fx ? inCheckinWindow(fx, cfg) : false,
        enabled: !(cms && cms.enabled === false),
        dateLabel: fx ? ddmmyyyy(fx.date) : '',
      });
    }
    if (request.method !== 'POST') return json(405, { ok: false });
    const body = ctx.body || {};
    if (body.age13 !== true) return json(403, { ok: false, stored: false, error: 'Matchday check-in is for fans aged 13 or over. Nothing was saved.' });
    if (!player) return json(400, { ok: false, error: 'Could not start a player id for this check-in.' });
    const result = await stampCheckin(env, {
      playerId: player.id,
      matchId: matchId || (fx && ctx.matchId(fx)),
      token,
      age13: true,
      fixture: fx,
      teamId: football.team,
      play,
      friendly: fx ? ctx.isFriendly(fx) : true,
    });
    if (result.ok && !result.already) await creditWallet(env, player.id, play, { source: 'checkin', matchId: matchId || (fx && ctx.matchId(fx)) });
    return json(result.status || 200, result);
  }

  if (path === '/api/play/passport' && request.method === 'GET') {
    const stamps = player ? await passport(env, player.id) : [];
    return json(200, {
      ok: true,
      stamps: stamps.map(s => ({ matchId: s.match_id, stampedAt: s.stamped_at, dateLabel: ddmmyyyy(s.match_id) })),
    });
  }

  if (path === '/api/play/rewards' && request.method === 'GET') {
    if (!rewardsReady(play)) return json(404, { ok: false, error: 'There are no streak rewards at the moment.' });
    if (player) await issueEligibleRewards(env, player.id, play);
    return json(200, {
      ok: true,
      milestones: rewardConfig(play),
      rewards: player ? await playerRewards(env, player.id) : [],
      terms: play.streakRewardTerms || 'Small club shop discounts only, for puzzle or history quiz streaks. No prize draws, jackpots, cash or cash equivalents. One reward per milestone per player. Forecast games never earn a discount.',
    });
  }

  if (path === '/api/play/poster' && request.method === 'GET') {
    if (!env.STATS_KEY) return json(404, { ok: false, error: 'Not found' });
    if (!statsKeyOk(request, env)) return json(401, { ok: false, error: 'Authentication required' });
    const matchId = line(url.searchParams.get('match') || '', 80);
    const fx = ctx.findFixture(football, matchId);
    if (!fx || fx.home.id !== football.team) return json(404, { ok: false, error: 'Home fixture not found.' });
    if (ctx.isFriendly(fx)) return json(400, { ok: false, error: 'Friendlies do not get a check-in poster.' });
    const cfg = checkinConfig(play);
    const cms = cmsMatch(cfg, matchId, fx) || {};
    const refresh = url.searchParams.get('refresh') === '1';
    const code = await ensureCheckinCode(env, ctx.matchId(fx), refresh ? String(Date.now()) : (cms.rotateNonce || '1'), { tokenMinutes: cfg.tokenMinutes, refresh });
    if (!code) return json(503, { ok: false, error: 'Check-in storage is not ready yet.' });
    const checkUrl = `${url.origin}/play/checkin?match=${encodeURIComponent(ctx.matchId(fx))}&code=${encodeURIComponent(code.token)}`;
    return json(200, {
      ok: true,
      match: ctx.publicMatch(fx),
      url: checkUrl,
      svg: qrSvg(checkUrl, 320),
      rotatedAt: code.rotated_at,
      expiresAt: code.expires_at,
      windowBefore: cfg.before,
      windowAfter: cfg.after,
    });
  }

  if (path === '/api/play/prizes' && request.method === 'GET') {
    if (!prizesEnabled(env)) return json(404, { ok: false, error: 'Not found' });
    return json(200, {
      ok: true,
      draft: true,
      games: ['puzzle', 'history'].filter(prizeEligible),
      notice: 'DRAFT - pending solicitor review',
    });
  }

  return null;
}

export async function afterGamePlay(env, play, playerId, game, extra) {
  if (!playerId) return;
  await creditWallet(env, playerId, play, { source: game, ...(extra || {}) });
  if (game === 'puzzle' && prizesEnabled(env) && prizeEligible('puzzle')) {
    await recordPrizeEntry(env, playerId, 'puzzle', extra && extra.roundId);
  }
  const challenge = challengeFor(play, game === 'predict' ? 'predictor' : game);
  if (challenge && extra) {
    let beat = false;
    if (challenge.game === 'puzzle') beat = beatPuzzle(challenge, extra.correct);
    if (challenge.game === 'predictor' && extra.finished) beat = beatPredictor(challenge, extra.home, extra.away, extra.gh, extra.ga, play);
    await recordChallengePlay(env, challenge, playerId, beat);
    extra.challenge = { ...publicChallenge(challenge), beat };
  }
}

export function sponsorPublic(play, game) {
  return publicChallenge(challengeFor(play, game));
}

export { recordShare, qrSvg, html };
