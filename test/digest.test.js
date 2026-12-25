import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const node = process.execPath;
const cwd = new URL('..', import.meta.url);

function runDigestWindow(tz) {
  const script = `
    import { digestWindow } from './server/lib/digest.js';
    const w = digestWindow(new Date('2026-03-11T09:00:00+05:30'));
    console.log(JSON.stringify({ start: w.start.toISOString(), end: w.end.toISOString(), ymd: w.ymd }));
  `;
  const out = execFileSync(node, ['--input-type=module', '-e', script], {
    cwd,
    env: { ...process.env, TZ: tz },
    encoding: 'utf8',
  }).trim();
  return JSON.parse(out);
}

test('digest window uses IST boundaries regardless of server timezone', () => {
  const utc = runDigestWindow('UTC');
  assert.equal(utc.ymd, '2026-03-10');
  assert.equal(utc.start, '2026-03-09T18:30:00.000Z'); // 00:00:00 IST
  assert.equal(utc.end, '2026-03-10T18:29:59.999Z');   // 23:59:59.999 IST

  // also stable on an IST server
  const ist = runDigestWindow('Asia/Calcutta');
  assert.equal(ist.start, '2026-03-09T18:30:00.000Z');
  assert.equal(ist.end, '2026-03-10T18:29:59.999Z');
});

test('late-night IST lead is included in next morning digest on a UTC server', () => {
  const script = `
    import { openDb, migrate } from './server/db.js';
    import { createMailer } from './server/lib/mailer.js';
    import { runDigest } from './server/lib/digest.js';
    const db = openDb(':memory:');
    migrate(db);
    const mailer = createMailer(db, { delayMs: 0 });
    // 10:30 PM IST on 2026-03-10 = 2026-03-10T17:00:00Z (late night)
    db.prepare("INSERT INTO leads (name,email,message,team,created_at) VALUES (?,?,?,?,?)")
      .run('Late Night','late@test.com','hi','sales','2026-03-10T17:00:00Z');
    // 12:15 AM IST on 2026-03-10 = 2026-03-09T18:45:00Z (just after midnight, still Mar 10 IST)
    db.prepare("INSERT INTO leads (name,email,message,team,created_at) VALUES (?,?,?,?,?)")
      .run('After Midnight','after@test.com','hi','sales','2026-03-09T18:45:00Z');
    const res = await runDigest(db, mailer, new Date('2026-03-11T09:00:00+05:30'));
    console.log(JSON.stringify({ count: res.count, names: res.leads.map(l => l.name) }));
  `;
  const out = execFileSync(node, ['--input-type=module', '-e', script], {
    cwd,
    env: { ...process.env, TZ: 'UTC' },
    encoding: 'utf8',
  }).trim();
  const res = JSON.parse(out);
  assert.equal(res.count, 2);
  assert.deepEqual(res.names, ['After Midnight', 'Late Night']);
});
