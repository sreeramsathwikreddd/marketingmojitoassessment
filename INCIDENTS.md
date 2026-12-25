# Incidents

## Bug 1 - Late-night leads missing from next morning's summary
- Symptom: Leads created late at night IST were missing from the next morning's 09:00 IST digest summary (prod runs on AWS Lambda).
- How found: Inspected `server/lib/digest.js` (`digestWindow`) against README (Lambda in ap-south-1, scheduler 09:00 IST, UTC `created_at` from `001_init.sql`). Reproduced by running the window calculation with `TZ=UTC` (real Lambda clock is UTC): for 2026-03-10 IST day, start resolved to `2026-03-10T00:00:00.000Z` (UTC midnight) instead of IST midnight.
- Root cause: `start` was built as `new Date(\`${ymd}T00:00:00\`)` (no timezone), so Node parsed it in server-local time. On UTC Lambda this shifted the window start +5:30, excluding leads from 00:00:00–05:29:59 IST (18:30:00Z previous day–23:59:59Z previous day) from that IST day's summary. `end` already used explicit `+05:30`.
- Fix: Made IST boundary explicit: `start = new Date(\`${ymd}T00:00:00+05:30\`)` in `server/lib/digest.js` (minimal, timezone-independent).
- Tests: Added `test/digest.test.js` (2 tests): asserts IST start/end ISO boundaries under `TZ=UTC` and `TZ=Asia/Calcutta`; asserts a 22:30 IST lead and a 00:15 IST lead are both included by the digest on a UTC server. Fails before fix, passes after.
- Risk/notes: No schema change. Digest window now deterministic regardless of server TZ; aligns with existing `+05:30` end bound.

## Bug 2 - "Leads today" counter drops back to zero on live site
- Symptom:
- How found:
- Root cause:
- Fix:
- Tests:
- Risk/notes:

## Bug 3 - Leads list slow with a few hundred leads
- Symptom:
- How found:
- Root cause:
- Fix:
- Tests:
- Risk/notes:

## Bug 4 - Sales manager seeing Accounts team leads
- Symptom:
- How found:
- Root cause:
- Fix:
- Tests:
- Risk/notes:

## Bug 5 - Notes empty after DB migration
- Symptom:
- How found:
- Root cause:
- Fix:
- Tests:
- Risk/notes:

## Bug 6 - Duplicate thank-you messages and duplicate leads
- Symptom:
- How found:
- Root cause:
- Fix:
- Tests:
- Risk/notes:
