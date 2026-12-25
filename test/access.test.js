import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, addUser } from './helpers.js';

test('sales manager sees only their team leads', async () => {
  const t = await startTestServer();
  try {
    addUser(t.db, { id: 1, role: 'manager', team: 'sales' });
    addUser(t.db, { id: 2, role: 'admin', team: 'sales' });

    // Sales lead
    await t.request('/api/leads', { method: 'POST', body: { name: 'Sales Lead', email: 's@mail.example', message: 'Hi', team: 'sales' } });
    // Accounts lead
    await t.request('/api/leads', { method: 'POST', body: { name: 'Accounts Lead', email: 'a@mail.example', message: 'Hi', team: 'accounts' } });

    const managerRes = await t.request('/api/leads', { userId: 1 });
    assert.equal(managerRes.status, 200);
    assert.deepEqual(managerRes.body.map((l) => l.name), ['Sales Lead']);

    // Admin still sees all leads
    const adminRes = await t.request('/api/leads', { userId: 2 });
    assert.equal(adminRes.status, 200);
    assert.equal(adminRes.body.length, 2);
  } finally {
    await t.close();
  }
});
