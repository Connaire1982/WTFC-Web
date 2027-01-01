import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb } from './d1-helper.mjs';
import { confirmSignup, createCrmSync, OutboxEmailSender, requestSignup, unsubscribeSignup } from '../play-mail.js';

function tokenFromOutbox(db) {
  const row = db.prepare('SELECT text_body FROM email_outbox ORDER BY id DESC LIMIT 1').get();
  const confirm = String(row.text_body).match(/token=([a-f0-9]+)/);
  return confirm && confirm[1];
}

test('signup stays pending until the confirmation link is used', async () => {
  const { db, FANS } = makeDb();
  const env = { FANS };
  const url = new URL('https://preview.example/');
  const sender = new OutboxEmailSender(env);
  const result = await requestSignup(env, url, { email: 'fan@example.com', consent: true, source: 'homepage' }, sender, createCrmSync(env));
  assert.equal(result.ok, true);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM signups').get().n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM signup_pending').get().n, 1);
  const token = tokenFromOutbox(db);
  const confirmed = await confirmSignup(env, token, createCrmSync(env));
  assert.equal(confirmed.ok, true);
  const row = db.prepare('SELECT email, consent_text, source, consented_at FROM signups WHERE email = ?').get('fan@example.com');
  assert.equal(row.source, 'homepage');
  assert.match(row.consent_text, /13 or over/);
  assert.ok(row.consented_at);
});

test('unsubscribe suppresses the address until a new confirmed opt-in', async () => {
  const { db, FANS } = makeDb();
  const env = { FANS };
  const url = new URL('https://preview.example/');
  const sender = new OutboxEmailSender(env);
  await requestSignup(env, url, { email: 'fan@example.com', consent: true, source: 'play-it-prompt' }, sender, createCrmSync(env));
  await confirmSignup(env, tokenFromOutbox(db), createCrmSync(env));
  const unsub = db.prepare('SELECT text_body FROM email_outbox WHERE kind = ?').get('confirm');
  const unsubToken = String(unsub.text_body).match(/unsubscribe\?token=([a-f0-9]+)/)[1];
  const gone = await unsubscribeSignup(env, unsubToken, sender, createCrmSync(env), url);
  assert.equal(gone.ok, true);
  const againUnsub = await unsubscribeSignup(env, unsubToken, sender, createCrmSync(env), url);
  assert.equal(againUnsub.ok, true);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM email_outbox WHERE kind = 'unsubscribe'").get().n, 1);
  const unsubMail = db.prepare("SELECT text_body FROM email_outbox WHERE kind = 'unsubscribe'").get();
  assert.match(unsubMail.text_body, /https:\/\/preview\.example\/play\/unsubscribe\?token=/);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM signups').get().n, 0);
  assert.equal(db.prepare('SELECT email FROM signup_suppression WHERE email = ?').get('fan@example.com').email, 'fan@example.com');
  await requestSignup(env, url, { email: 'fan@example.com', consent: true, source: 'homepage' }, sender, createCrmSync(env));
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM signups').get().n, 0);
  await confirmSignup(env, tokenFromOutbox(db), createCrmSync(env));
  const again = db.prepare('SELECT consented_at, consent_text FROM signups WHERE email = ?').get('fan@example.com');
  assert.ok(again.consented_at);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM signup_suppression').get().n, 0);
});

test('expired confirmation tokens are rejected', async () => {
  const { db, FANS } = makeDb();
  const env = { FANS };
  const url = new URL('https://preview.example/');
  await requestSignup(env, url, { email: 'fan@example.com', consent: true, source: 'checkin' }, new OutboxEmailSender(env), createCrmSync(env));
  db.prepare('UPDATE signup_pending SET confirm_expires_at = ?').run('2020-01-01T00:00:00.000Z');
  const result = await confirmSignup(env, tokenFromOutbox(db), createCrmSync(env));
  assert.equal(result.ok, false);
  assert.match(result.error, /expired/);
});
