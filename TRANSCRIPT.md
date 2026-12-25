# AI Transcript (unedited)

## Session log
- Tool/model: OpenCode / Big Pickle
- Workspace: A:\5.Projects & Information\2.Company Assessment Project & Others Projects\Marketing Mojito\marketing-mojito-lead-desk
- Note: Session transcript/notes appended during work.

### Prompt 1 (orientation)
- Read-only orientation completed. Mapped 6 bugs to candidate files. Identified Node v20.19.6 blocker (no node:sqlite).

### Prompt 2 (blocked pre-flight)
- Re-checked environment: Node v20.19.6 active, node:sqlite unavailable. Stopped per pre-flight.

### Prompt 3 (this session - fix Bugs 1-6)
- Re-checked environment: Node v26.15.1 active, node:sqlite OK.
- Restored unrelated package-lock.json noise (`git checkout -- package-lock.json`).
- Ensured INCIDENTS.md has Bug 1-6 sections.
- Next: run baseline tests, then fix Bugs 1-6 one-by-one with failing test -> fix -> pass -> incident update -> commit.

### Bug 1 (fixed)
- Command: node --test test/
- Baseline: 4 pass, 0 fail (health, create lead+thank-you, reject missing email, admin list).
- Repro (TZ=UTC): digestWindow start became 2026-03-10T00:00:00.000Z (wrong, UTC midnight) instead of 2026-03-09T18:30:00.000Z (IST midnight); late-night/after-midnight IST leads missed.
- Added test/digest.test.js (2 tests) -> FAIL before fix.
- Fix: server/lib/digest.js start boundary set to explicit +05:30.
- Tests after fix: node --test test/ -> 6 pass, 0 fail.
- Commit: f004149 Fix Bug 1: make IST digest window timezone-explicit

### Bug 2 (fixed)
- Repro: same DB, new app instance -> /api/stats returned leadsToday 0 (in-memory reset).
- Added test/stats.test.js (2 tests) -> FAIL before fix (0 !== 1).
- Fix: server/app.js removed in-memory counter; /api/stats computes COUNT(*) for current IST day window from DB.
- Tests after fix: node --test test/ -> 8 pass, 0 fail.
- Commit: 1f7e0ba Fix Bug 2: make leads-today counter DB-backed and durable

### Bug 3 (fixed)
- Repro: query-count test showed 62 DB prepares for 30-lead list (N+1).
- Added test/leads_n1.test.js -> FAIL before fix (expected <=3, got 62).
- Fix: server/app.js GET /api/leads uses single LEFT JOIN + COUNT(notes.id) grouped query.
- Tests after fix: node --test test/ -> 9 pass, 0 fail.
- Commit: ebb5ed4 Fix Bug 3: remove N+1 queries from leads list

### Bug 4 (fixed)
- Repro: sales manager saw Accounts lead (got both teams).
- Added test/access.test.js -> FAIL before fix.
- Fix: server/lib/access.js manager scoped to own team; admin remains global.
- Tests after fix: node --test test/ -> 10 pass, 0 fail.
- Commit: da22a7a Fix Bug 4: scope managers to their own team

### Bug 5 (fixed)
- Repro: applied 001-003, inserted legacy body-only note, API returned text null.
- Added test/notes_migration.test.js -> FAIL before fix (null !== "Legacy note text").
- Fix: added server/migrations/004_backfill_notes_content.sql (UPDATE notes SET content = body WHERE content IS NULL). Did not edit 003.
- Tests after fix: node --test test/ -> 11 pass, 0 fail.
- Commit: 2e7de0e Fix Bug 5: backfill notes content with new migration

### Bug 6 (fixed)
- Repro: same submission_id POSTed twice -> 2 leads, 2 outbox rows.
- Added test/dedupe.test.js -> FAIL before fix (2 !== 1).
- Fix: 005_unique_submission_id.sql partial unique index; POST /api/leads idempotent (existing submission_id returns existing lead, unique-constraint race handled), mail sent only on new insert; EnquiryForm.jsx disables submit while sending.
- Tests after fix: node --test test/ -> 12 pass, 0 fail.
- Commit: (final commit)

### Final verification
- node --test test/ => 12 pass, 0 fail.
