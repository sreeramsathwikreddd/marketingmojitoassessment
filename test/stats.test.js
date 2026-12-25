import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, migrate } from '../server/db.js';
import { createApp } from '../server/app.js';
import { createMailer } from '../server/lib/mailer.js';

async function startOnDb(db, { clock } = {}) {
  const app = createApp({ db, mailer: createMailer(db, { delayMs: 0 }), clock });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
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

test('leads today counter is durable across app instances (same DB)', async () => {
  const db = openDb(':memory:');
  migrate(db);
  const clock = () => new Date('2026-03-10T10:00:00+05:30'); // 10:00 IST
  // Lead created today in IST (09:30 IST = 04:00:00Z)
  db.prepare("INSERT INTO leads (name,email,message,team,created_at) VALUES (?,?,?,?,?)")
    .run('A', 'a@mail.example', 'Hi', 'sales', '2026-03-10T04:00:00Z');

  const t1 = await startOnDb(db, { clock });
  try {
    const s1 = await t1.request('/api/stats');
    assert.equal(s1.body.leadsToday, 1);
  } finally {
    await t1.close();
  }

  // New instance / restart (simulates Lambda cold start / different instance).
  const t2 = await startOnDb(db, { clock });
  try {
    const s2 = await t2.request('/api/stats');
    assert.equal(s2.body.leadsToday, 1);
  } finally {
    await t2.close();
  }
});

test('leads today counts only current IST day', async () => {
  const db = openDb(':memory:');
  migrate(db);
  const clock = () => new Date('2026-03-10T10:00:00+05:30'); // 10:00 IST, Mar 10
  // Yesterday IST (Mar 9 22:00 IST = 16:30:00Z) - should NOT count
  db.prepare("INSERT INTO leads (name,email,message,team,created_at) VALUES (?,?,?,?,?)")
    .run('Yesterday', 'y@mail.example', 'Hi', 'sales', '2026-03-09T16:30:00Z');
  // Today IST (Mar 10 00:30 IST = Mar 9 19:00:00Z) - SHOULD count
  db.prepare("INSERT INTO leads (name,email,message,team,created_at) VALUES (?,?,?,?,?)")
    .run('TodayEarly', 't@mail.example', 'Hi', 'sales', '2026-03-09T19:00:00Z');

  const t = await startOnDb(db, { clock });
  try {
    const s = await t.request('/api/stats');
    assert.equal(s.body.leadsToday, 1);
  } finally {
    await t.close();
  }
});
