import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, migrate } from '../server/db.js';
import { createApp } from '../server/app.js';
import { createMailer } from '../server/lib/mailer.js';

const MIGRATIONS_DIR = join(dirname(fileURLToPath(import.meta.url)), '../server/migrations');

async function startOnDb(db) {
  const app = createApp({ db, mailer: createMailer(db, { delayMs: 0 }) });
  const server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = async (path, { method = 'GET', body, userId } = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'content-type': 'application/json', ...(userId ? { 'x-user-id': String(userId) } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  return { request, close: () => new Promise((r) => server.close(r)) };
}

test('legacy notes remain visible after migration 003 (backfilled by later migration)', async () => {
  const db = openDb(':memory:');
  // Simulate production: 001-003 already applied.
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
  for (const file of ['001_init.sql', '002_notes.sql', '003_notes_content.sql']) {
    db.exec(readFileSync(join(MIGRATIONS_DIR, file), 'utf8'));
    db.prepare('INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)').run(file, '2026-01-01T00:00:00Z');
  }

  // Legacy data existed with body populated (content was NULL at time of 003).
  db.prepare('INSERT INTO users (id,name,email,role,team) VALUES (?,?,?,?,?)').run(1, 'Admin', 'a@test.com', 'admin', 'sales');
  db.prepare("INSERT INTO leads (name,email,message,team,created_at) VALUES (?,?,?,?,?)")
    .run('Lead', 'l@test.com', 'hi', 'sales', '2026-03-10T10:00:00Z');
  db.prepare("INSERT INTO notes (lead_id,author_id,body,created_at) VALUES (?,?,?,?)")
    .run(1, 1, 'Legacy note text', '2026-03-10T10:00:00Z');

  // Apply any pending migrations (004 backfill, when present).
  migrate(db);

  const t = await startOnDb(db);
  try {
    const res = await t.request('/api/leads/1', { userId: 1 });
    assert.equal(res.status, 200);
    assert.equal(res.body.notes.length, 1);
    assert.equal(res.body.notes[0].text, 'Legacy note text');
  } finally {
    await t.close();
  }
});
