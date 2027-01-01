// Sponsor-branded challenges for the Daily puzzle or Predictor.
// Predictor beat-the-sponsor is for display only and never awards a prize or discount.

import { predictorPoints, pointsConfig } from './play-tables.js';

function londonDate() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

export function activeChallenges(play, date) {
  const day = date || londonDate();
  return (play && play.sponsorChallenges || []).filter(c => {
    if (!c || !c.id || !c.name) return false;
    if (c.game !== 'puzzle' && c.game !== 'predictor') return false;
    if (c.startDate && day < c.startDate) return false;
    if (c.endDate && day > c.endDate) return false;
    return true;
  });
}

export function challengeFor(play, game, date) {
  return activeChallenges(play, date).find(c => c.game === game) || null;
}

export function publicChallenge(challenge) {
  if (!challenge) return null;
  return {
    id: challenge.id,
    game: challenge.game,
    name: challenge.name,
    logo: challenge.logo || '',
    beatEnabled: challenge.beatEnabled !== false,
    startDate: challenge.startDate || '',
    endDate: challenge.endDate || '',
  };
}

export function beatPuzzle(challenge, fanCorrect) {
  if (!challenge || challenge.beatEnabled === false) return false;
  const sponsorCorrect = String(challenge.sponsorPuzzleCorrect) === 'true' || challenge.sponsorPuzzleCorrect === true;
  return !!fanCorrect && !sponsorCorrect;
}

export function beatPredictor(challenge, fanHome, fanAway, gh, ga, play) {
  if (!challenge || challenge.beatEnabled === false) return false;
  const cfg = pointsConfig(play);
  const fan = predictorPoints(fanHome, fanAway, gh, ga, cfg);
  const sponsor = predictorPoints(Number(challenge.sponsorHomeGoals) || 0, Number(challenge.sponsorAwayGoals) || 0, gh, ga, cfg);
  return fan > sponsor;
}

export async function recordChallengePlay(env, challenge, playerId, beat) {
  if (!challenge || !playerId) return;
  try {
    await env.FANS.prepare(
      `INSERT INTO sponsor_challenge_plays (challenge_id, player_id, game, beat, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5)
       ON CONFLICT(challenge_id, player_id) DO UPDATE SET beat = ?4`
    ).bind(challenge.id, playerId, challenge.game, beat ? 1 : 0, new Date().toISOString()).run();
  } catch (e) {
    if (!/no such table|D1_ERROR/i.test(String(e && e.message || e))) console.error('sponsor challenge record failed', String(e));
  }
}

export async function sponsorReport(env) {
  try {
    const rows = (await env.FANS.prepare(
      `SELECT challenge_id, game, COUNT(*) AS plays, COUNT(DISTINCT player_id) AS players, SUM(beat) AS beats
       FROM sponsor_challenge_plays GROUP BY challenge_id, game`
    ).all()).results || [];
    return rows.map(r => ({
      challengeId: r.challenge_id,
      game: r.game,
      plays: Number(r.plays) || 0,
      uniquePlayers: Number(r.players) || 0,
      beatRate: r.plays ? Math.round((Number(r.beats) || 0) * 1000 / r.plays) / 10 : 0,
    }));
  } catch (e) {
    if (/no such table|D1_ERROR/i.test(String(e && e.message || e))) return [];
    throw e;
  }
}
