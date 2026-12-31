import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const root = new URL('../', import.meta.url);

export function makeDb() {
  const db = new DatabaseSync(':memory:');
  for (const f of fs.readdirSync(new URL('migrations/', root)).filter(f => f.endsWith('.sql')).sort()) {
    db.exec(fs.readFileSync(new URL('migrations/' + f, root), 'utf8'));
  }
  const prepare = sql => {
    let args = [];
    return {
      bind(...a) { args = a; return this; },
      async first() { return db.prepare(sql).get(...args) || null; },
      async all() { return { results: db.prepare(sql).all(...args) }; },
      async run() { const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
    };
  };
  return {
    db,
    FANS: { prepare, async batch(items) { return Promise.all(items.map(i => i.run())); } },
  };
}

export function addPlayer(db, id = '11111111-1111-4111-8111-111111111111') {
  db.prepare('INSERT INTO play_players (player_id, nickname, created_at, last_seen_at) VALUES (?, ?, ?, ?)').run(id, 'Point Fan 1001', '2026-12-01T12:00:00.000Z', '2026-12-01T12:00:00.000Z');
  return id;
}
