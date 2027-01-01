// Signup double opt-in, unsubscribe, suppression, EmailSender and CrmSync.
// Preview and local hosts always use the D1 outbox. No CRM API is called.

export const CONSENT = "Yes, Warrenpoint Town FC can email me club news, tickets and offers. I'm 13 or over.";
const TOKEN_HOURS = 48;
const EMAIL_RE = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;

const line = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max);

export function allowedSource(value) {
  const s = line(value, 40).toLowerCase();
  return ['homepage', 'play-it-prompt', 'checkin'].includes(s) ? s : '';
}

function missingTable(err) {
  return /no such table|D1_ERROR/i.test(String(err && err.message || err));
}

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

function randomToken() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
}

function addHours(hours) {
  return new Date(Date.now() + hours * 3600000).toISOString();
}

export function isLiveMailHost(url) {
  return url && (url.hostname === 'warrenpointtownfc.co.uk' || url.hostname === 'www.warrenpointtownfc.co.uk');
}

export function mailOrigin(env, url) {
  const configured = String((env && env.APP_ORIGIN) || '').replace(/\/$/, '');
  if (/^https?:\/\//i.test(configured)) return configured;
  return url && url.origin ? url.origin : '';
}

export function emailSendingEnabled(env, url) {
  const flag = String(env.EMAIL_SENDING_ENABLED || '').toLowerCase();
  return isLiveMailHost(url) && (flag === '1' || flag === 'true' || flag === 'yes') && !!env.EMAIL;
}

// Confirmation links need a working email service. Until EMAIL_SENDING_ENABLED is set, a sign-up
// with the consent box ticked goes straight on the list, so nobody waits for an email that never comes.
// With the flag set, preview hosts use the outbox and the live site needs the EMAIL binding too.
export function confirmationsOn(env, url) {
  if (isLiveMailHost(url)) return emailSendingEnabled(env, url);
  return /^(1|true|yes)$/i.test(String((env && env.EMAIL_SENDING_ENABLED) || ''));
}

export class OutboxEmailSender {
  constructor(env) { this.env = env; this.name = 'outbox'; }
  async send(message) {
    const to = line(message && message.to, 200).toLowerCase();
    if (!EMAIL_RE.test(to) || /[,;]/.test(String(message.to || ''))) throw new Error('single recipient required');
    await this.env.FANS.prepare(
      'INSERT INTO email_outbox (recipient, subject, text_body, html_body, kind, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)'
    ).bind(to, line(message.subject, 180), String(message.text || ''), String(message.html || ''), line(message.kind, 40) || 'transactional', new Date().toISOString()).run();
    return { ok: true, provider: 'outbox' };
  }
}

export class CloudflareEmailSender {
  constructor(env) { this.env = env; this.name = 'cloudflare'; }
  async send(message) {
    const to = line(message && message.to, 200).toLowerCase();
    if (!EMAIL_RE.test(to) || /[,;]/.test(String(message.to || ''))) throw new Error('single recipient required');
    if (!this.env.EMAIL || typeof this.env.EMAIL.send !== 'function') throw new Error('Cloudflare Email Sending is not configured');
    const from = line(this.env.EMAIL_FROM, 200) || 'Warrenpoint Town FC <news@warrenpointtownfc.co.uk>';
    await this.env.EMAIL.send({
      to,
      from,
      subject: line(message.subject, 180),
      text: String(message.text || ''),
      html: String(message.html || ''),
    });
    return { ok: true, provider: 'cloudflare' };
  }
}

export function createEmailSender(env, url) {
  if (emailSendingEnabled(env, url)) return new CloudflareEmailSender(env);
  return new OutboxEmailSender(env);
}

export class HeldCrmSync {
  constructor(env) { this.env = env; this.name = 'held'; }
  async sync(action, contact) {
    if (!this.env.FANS) return { ok: true, held: true };
    try {
      await this.env.FANS.prepare(
        'INSERT INTO crm_sync_hold (email, action, payload_json, created_at) VALUES (?1, ?2, ?3, ?4)'
      ).bind(line(contact && contact.email, 200), line(action, 40), JSON.stringify({ source: contact && contact.source, status: contact && contact.status }), new Date().toISOString()).run();
    } catch (e) {
      if (!missingTable(e)) console.error('crm hold failed', String(e));
    }
    return { ok: true, held: true, provider: 'held' };
  }
}

export class BrevoCrmSync {
  constructor(env) { this.env = env; this.name = 'brevo'; }
  async sync() {
    return { ok: true, held: true, stub: true, provider: 'brevo' };
  }
}

export class HubSpotCrmSync {
  constructor(env) { this.env = env; this.name = 'hubspot'; }
  async sync() {
    return { ok: true, held: true, stub: true, provider: 'hubspot' };
  }
}

export function createCrmSync(env) {
  const choice = String(env.CRM_PROVIDER || 'held').toLowerCase();
  if (choice === 'brevo') return new BrevoCrmSync(env);
  if (choice === 'hubspot') return new HubSpotCrmSync(env);
  return new HeldCrmSync(env);
}

function mailBodies(kind, links) {
  if (kind === 'confirm') {
    const text = `Please confirm your Warrenpoint Town FC email sign-up.\n\nConfirm: ${links.confirm}\n\nIf you did not ask for this, ignore this email.\n\nUnsubscribe: ${links.unsubscribe}`;
    const html = `<p>Please confirm your Warrenpoint Town FC email sign-up.</p><p><a href="${links.confirm}">Confirm my email</a></p><p>If you did not ask for this, ignore this email.</p><p><a href="${links.unsubscribe}">Unsubscribe</a></p>`;
    return { subject: 'Confirm your Warrenpoint Town FC email', text, html };
  }
  const text = `You are unsubscribed from Warrenpoint Town FC emails.\n\nIf this was a mistake, sign up again and confirm the new email.\n\nUnsubscribe: ${links.unsubscribe}`;
  const html = `<p>You are unsubscribed from Warrenpoint Town FC emails.</p><p>If this was a mistake, sign up again and confirm the new email.</p><p><a href="${links.unsubscribe}">Unsubscribe</a></p>`;
  return { subject: 'You are unsubscribed from Warrenpoint Town FC emails', text, html };
}

export async function directSignup(env, body) {
  const email = line(body.email, 200).toLowerCase();
  if (body.consent !== true || !EMAIL_RE.test(email)) return { ok: false, status: 400, error: 'Please check the sign-up form.' };
  const now = new Date();
  const stamp = now.toISOString();
  const old = new Date(now);
  old.setFullYear(old.getFullYear() - 2);
  await env.FANS.batch([
    env.FANS.prepare(
      `INSERT INTO signups (email, name, consent_text, source, consented_at, last_seen_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?5) ON CONFLICT(email) DO UPDATE SET last_seen_at = ?5`
    ).bind(email, line(body.name, 24), CONSENT, allowedSource(body.source) || 'play-it', stamp),
    env.FANS.prepare('DELETE FROM signups WHERE last_seen_at < ?1').bind(old.toISOString()),
  ]);
  const playerId = line(body.playerId, 36);
  if (body.linkPlayer === true && /^[0-9a-f-]{36}$/i.test(playerId)) {
    await env.FANS.prepare(
      `INSERT INTO signup_meta (email, player_id, status, unsubscribe_token_hash, confirmed_at, unsubscribed_at)
       VALUES (?1, ?2, 'confirmed', ?3, ?4, NULL)
       ON CONFLICT(email) DO NOTHING`
    ).bind(email, playerId, await sha256(randomToken()), stamp).run();
  }
  return { ok: true, message: "Thanks, you're on the club email list." };
}

export async function requestSignup(env, url, body, sender, crm) {
  const email = line(body.email, 200).toLowerCase();
  const name = line(body.name, 24);
  const source = allowedSource(body.source);
  if (body.consent !== true || !EMAIL_RE.test(email) || !source) return { ok: false, status: 400, error: 'Please check the sign-up form.' };
  const playerId = body.linkPlayer === true && /^[0-9a-f-]{36}$/i.test(line(body.playerId, 36)) ? line(body.playerId, 36) : null;
  const confirmToken = randomToken();
  const unsubToken = randomToken();
  const now = new Date().toISOString();
  await env.FANS.prepare(
    `INSERT INTO signup_pending (email, name, consent_text, source, player_id, confirm_token_hash, confirm_expires_at, unsubscribe_token_hash, created_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
     ON CONFLICT(email) DO UPDATE SET name = ?2, consent_text = ?3, source = ?4, player_id = ?5, confirm_token_hash = ?6, confirm_expires_at = ?7, unsubscribe_token_hash = ?8, created_at = ?9`
  ).bind(email, name, CONSENT, source, playerId, await sha256(confirmToken), addHours(TOKEN_HOURS), await sha256(unsubToken), now).run();
  const origin = mailOrigin(env, url);
  const links = {
    confirm: `${origin}/play/confirm?token=${confirmToken}`,
    unsubscribe: `${origin}/play/unsubscribe?token=${unsubToken}`,
  };
  const mail = mailBodies('confirm', links);
  await sender.send({ to: email, ...mail, kind: 'confirm' });
  if (crm) await crm.sync('pending', { email, source, status: 'pending' });
  return { ok: true, pending: true, message: 'Check your email and confirm the sign-up. You are not on the list until you click the link.' };
}

export async function confirmSignup(env, token, crm) {
  const hash = await sha256(line(token, 80));
  const pending = await env.FANS.prepare('SELECT * FROM signup_pending WHERE confirm_token_hash = ?1').bind(hash).first();
  if (!pending) return { ok: false, status: 400, error: 'That confirmation link is not valid.' };
  if (Date.parse(pending.confirm_expires_at) < Date.now()) {
    await env.FANS.prepare('DELETE FROM signup_pending WHERE email = ?1').bind(pending.email).run();
    return { ok: false, status: 400, error: 'That confirmation link has expired. Please sign up again.' };
  }
  const now = new Date().toISOString();
  await env.FANS.prepare(
    `INSERT INTO signups (email, name, consent_text, source, consented_at, last_seen_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?5)
     ON CONFLICT(email) DO UPDATE SET name = ?2, consent_text = ?3, source = ?4, consented_at = ?5, last_seen_at = ?5`
  ).bind(pending.email, pending.name, pending.consent_text, pending.source, now).run();
  await env.FANS.prepare(
    `INSERT INTO signup_meta (email, player_id, status, unsubscribe_token_hash, confirmed_at, unsubscribed_at)
     VALUES (?1, ?2, 'confirmed', ?3, ?4, NULL)
     ON CONFLICT(email) DO UPDATE SET player_id = ?2, status = 'confirmed', unsubscribe_token_hash = ?3, confirmed_at = ?4, unsubscribed_at = NULL`
  ).bind(pending.email, pending.player_id, pending.unsubscribe_token_hash, now).run();
  await env.FANS.prepare('DELETE FROM signup_suppression WHERE email = ?1').bind(pending.email).run();
  await env.FANS.prepare('DELETE FROM signup_pending WHERE email = ?1').bind(pending.email).run();
  if (crm) await crm.sync('confirm', { email: pending.email, source: pending.source, status: 'confirmed' });
  return { ok: true, email: pending.email };
}

export async function unsubscribeSignup(env, token, sender, crm, url) {
  const hash = await sha256(line(token, 80));
  let email = '';
  const meta = await env.FANS.prepare('SELECT email, status, unsubscribe_mailed_at FROM signup_meta WHERE unsubscribe_token_hash = ?1').bind(hash).first();
  const pending = meta ? null : await env.FANS.prepare('SELECT email FROM signup_pending WHERE unsubscribe_token_hash = ?1').bind(hash).first();
  email = (meta && meta.email) || (pending && pending.email) || '';
  if (!email) {
    const suppressed = await env.FANS.prepare('SELECT email FROM signup_meta WHERE unsubscribe_token_hash = ?1').bind(hash).first();
    if (suppressed) return { ok: true, already: true };
    return { ok: false, status: 400, error: 'That unsubscribe link is not valid.' };
  }
  const already = !!(await env.FANS.prepare('SELECT email FROM signup_suppression WHERE email = ?1').bind(email).first());
  const now = new Date().toISOString();
  await env.FANS.prepare('INSERT INTO signup_suppression (email, reason, created_at) VALUES (?1, ?2, ?3) ON CONFLICT(email) DO UPDATE SET reason = ?2, created_at = ?3').bind(email, 'unsubscribe', now).run();
  await env.FANS.prepare(
    `INSERT INTO signup_meta (email, player_id, status, unsubscribe_token_hash, confirmed_at, unsubscribed_at, unsubscribe_mailed_at)
     VALUES (?1, NULL, 'unsubscribed', ?2, NULL, ?3, NULL)
     ON CONFLICT(email) DO UPDATE SET status = 'unsubscribed', unsubscribed_at = COALESCE(signup_meta.unsubscribed_at, ?3)`
  ).bind(email, hash, now).run();
  await env.FANS.prepare('DELETE FROM signup_pending WHERE email = ?1').bind(email).run();
  await env.FANS.prepare('DELETE FROM signups WHERE email = ?1').bind(email).run();
  const mailed = meta && meta.unsubscribe_mailed_at;
  if (sender && !already && !mailed) {
    const origin = mailOrigin(env, url);
    const mail = mailBodies('unsubscribed', { unsubscribe: `${origin}/play/unsubscribe?token=${token}`, confirm: '' });
    try {
      await sender.send({ to: email, ...mail, kind: 'unsubscribe' });
      await env.FANS.prepare('UPDATE signup_meta SET unsubscribe_mailed_at = ?1 WHERE email = ?2').bind(now, email).run();
    } catch (e) { console.error('unsubscribe mail failed', String(e)); }
  }
  if (crm && !already) await crm.sync('unsubscribe', { email, status: 'unsubscribed' });
  return { ok: true, already };
}

export async function signupBlocked(env, email) {
  const row = await env.FANS.prepare('SELECT email FROM signup_suppression WHERE email = ?1').bind(email).first();
  return !!row;
}

export async function listOutbox(env, limit) {
  try {
    return (await env.FANS.prepare('SELECT id, recipient, subject, kind, created_at, text_body FROM email_outbox ORDER BY id DESC LIMIT ?1').bind(limit || 30).all()).results || [];
  } catch (e) {
    if (missingTable(e)) return [];
    throw e;
  }
}
