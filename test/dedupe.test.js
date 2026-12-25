import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers.js';

test('duplicate submission_id does not create duplicate lead or thank-you email', async () => {
  const t = await startTestServer();
  try {
    const body = { name: 'Test', email: 't@mail.example', message: 'Hi', submission_id: 'sub-dup-1' };
    const r1 = await t.request('/api/leads', { method: 'POST', body });
    const r2 = await t.request('/api/leads', { method: 'POST', body });
    assert.equal(r1.status, 201);
    assert.ok(r2.status === 200 || r2.status === 201);
    assert.equal(r2.body.id, r1.body.id);
    assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM leads').get().n, 1);
    assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM outbox').get().n, 1);
  } finally {
    await t.close();
  }
});
