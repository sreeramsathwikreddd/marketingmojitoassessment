import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, migrate } from '../server/db.js';
import { createApp } from '../server/app.js';
import { createMailer } from '../server/lib/mailer.js';

async function startOnDb(db, { clock } = {}) {
  const app = createApp({ db, mailer: createMailer(db, { delayMs: 0 }), clock });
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

test('GET /api/leads does not issue per-lead queries (no N+1)', async () => {
  const db = openDb(':memory:');
  migrate(db);
  db.prepare('INSERT INTO users (id,name,email,role,team) VALUES (?,?,?,?,?)').run(1, 'Admin', 'a@test.com', 'admin', 'sales');

  const insertLead = db.prepare('INSERT INTO leads (name,email,message,team,owner_id,created_at) VALUES (?,?,?,?,?,?)');
  const insertNote = db.prepare('INSERT INTO notes (lead_id,author_id,body,created_at) VALUES (?,?,?,?)');
  for (let i = 0; i < 30; i++) {
    const { lastInsertRowid } = insertLead.run(`Lead ${i}`, `l${i}@test.com`, 'hi', 'sales', 1, `2026-03-10T10:${String(i).padStart(2,'0')}:00Z`);
    insertNote.run(Number(lastInsertRowid), 1, 'note', '2026-03-10T10:00:00Z');
  }

  let queryCount = 0;
  const origPrepare = db.prepare.bind(db);
  db.prepare = (sql) => { queryCount++; return origPrepare(sql); };

  const t = await startOnDb(db);
  try {
    const before = queryCount;
    const res = await t.request('/api/leads', { userId: 1 });
    const used = queryCount - before;
    assert.equal(res.status, 200);
    assert.equal(res.body.length, 30);
    // Should be a small constant (1 joined query), not 1 + 2*N.
    assert.ok(used <= 3, `expected <= 3 queries, got ${used} (N+1)`);
  } finally {
    await t.close();
  }
});
