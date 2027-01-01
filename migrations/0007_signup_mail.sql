-- Additive double opt-in, suppression, outbox and CRM hold tables.
-- Creates signups if a local database does not have it yet. Does not drop signups.
-- Apply to a separate development database first:
--   wrangler d1 execute <DEV_DB_NAME> --local --file=migrations/0007_signup_mail.sql
--   wrangler d1 execute <DEV_DB_NAME> --remote --file=migrations/0007_signup_mail.sql

CREATE TABLE IF NOT EXISTS signups (
  email TEXT PRIMARY KEY,
  name TEXT,
  consent_text TEXT,
  source TEXT,
  consented_at TEXT,
  last_seen_at TEXT
);

CREATE TABLE IF NOT EXISTS signup_pending (
  email TEXT PRIMARY KEY,
  name TEXT,
  consent_text TEXT NOT NULL,
  source TEXT NOT NULL,
  player_id TEXT,
  confirm_token_hash TEXT NOT NULL,
  confirm_expires_at TEXT NOT NULL,
  unsubscribe_token_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS signup_meta (
  email TEXT PRIMARY KEY,
  player_id TEXT,
  status TEXT NOT NULL,
  unsubscribe_token_hash TEXT NOT NULL,
  confirmed_at TEXT,
  unsubscribed_at TEXT
);

CREATE TABLE IF NOT EXISTS signup_suppression (
  email TEXT PRIMARY KEY,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS email_outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  recipient TEXT NOT NULL,
  subject TEXT NOT NULL,
  text_body TEXT NOT NULL,
  html_body TEXT NOT NULL,
  kind TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS crm_sync_hold (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL,
  action TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_outbox_created ON email_outbox (created_at);
