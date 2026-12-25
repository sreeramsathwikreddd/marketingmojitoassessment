# Incidents

## Bug 1 - Late-night leads missing from next morning's summary
- Symptom: Leads created late at night IST were missing from the next morning's 09:00 IST digest summary (prod runs on AWS Lambda).
- How found: Inspected `server/lib/digest.js` (`digestWindow`) against README (Lambda in ap-south-1, scheduler 09:00 IST, UTC `created_at` from `001_init.sql`). Reproduced by running the window calculation with `TZ=UTC` (real Lambda clock is UTC): for 2026-03-10 IST day, start resolved to `2026-03-10T00:00:00.000Z` (UTC midnight) instead of IST midnight.
- Root cause: `start` was built as `new Date(\`${ymd}T00:00:00\`)` (no timezone), so Node parsed it in server-local time. On UTC Lambda this shifted the window start +5:30, excluding leads from 00:00:00–05:29:59 IST (18:30:00Z previous day–23:59:59Z previous day) from that IST day's summary. `end` already used explicit `+05:30`.
- Fix: Made IST boundary explicit: `start = new Date(\`${ymd}T00:00:00+05:30\`)` in `server/lib/digest.js` (minimal, timezone-independent).
- Tests: Added `test/digest.test.js` (2 tests): asserts IST start/end ISO boundaries under `TZ=UTC` and `TZ=Asia/Calcutta`; asserts a 22:30 IST lead and a 00:15 IST lead are both included by the digest on a UTC server. Fails before fix, passes after.
- Risk/notes: No schema change. Digest window now deterministic regardless of server TZ; aligns with existing `+05:30` end bound.

## Bug 2 - "Leads today" counter drops back to zero on live site
- Symptom: Dashboard "Leads today" intermittently dropped to zero on live (Lambda) but appeared stable on a developer's single-process laptop.
- How found: Inspected `server/app.js` (`leadsToday`/`counterDay` in-memory, `/api/stats`, POST increment) and README notes (Lambda multi-instance, instances freeze/shut down, requests routed to any instance). Reproduced by creating a lead on one app instance then reading `/api/stats` from a new instance backed by the same DB — counter reset to 0.
- Root cause: `leadsToday` was process-local in-memory state (`let leadsToday = 0`) reset on new process/instance and only incremented in the instance that handled POST. In Lambda (multi-instance, freeze/shutdown) this state is not shared or durable; restarts/cold starts show 0.
- Fix: Removed in-memory counter/reset logic. `GET /api/stats` now computes `COUNT(*)` from SQLite for the current IST day window (explicit `+05:30` bounds, clock-injected) so it is durable and instance-independent. (`server/app.js` only; no schema change.)
- Tests: Added `test/stats.test.js` (2 tests): counter persists across two app instances on same DB; only current IST-day leads are counted. Fails before fix, passes after.
- Risk/notes: Stats is now a DB read per poll (cheap, indexed by table scan on small table; acceptable for this app). IST day window uses explicit +05:30 bounds consistent with Bug 1; created_at remains UTC from DB default.

## Bug 3 - Leads list slow with a few hundred leads
- Symptom: Leads list took several seconds to load with a few hundred leads (prod: each SQLite query is ~10ms network round trip).
- How found: Inspected `GET /api/leads` in `server/app.js`: it selected all leads then looped per lead to fetch owner name and note count. Added a query-counting test (30 leads) showing 62 DB prepares for one request (1 + 2*N pattern).
- Root cause: Classic N+1 query pattern in `GET /api/leads` (one owner lookup + one notes COUNT per lead). With ~400 leads this becomes ~801 round trips (~8s at 10ms/query), matching the reported latency.
- Fix: Replaced the per-lead loop with a single grouped query using `LEFT JOIN users owner` and `LEFT JOIN notes` + `COUNT(notes.id)` grouped by `leads.id`, preserving response shape (`owner_name`, `notes_count`).
- Tests: Added `test/leads_n1.test.js` asserting a 30-lead list request uses <= 3 DB prepares. Fails before fix (62 queries), passes after.
- Risk/notes: Query shape is equivalent for existing fields; `GROUP BY leads.id` is valid for SQLite and returns one row per lead. No schema/index changes.

## Bug 4 - Sales manager seeing Accounts team leads
- Symptom: A sales manager could see leads belonging to the Accounts team (and vice versa), violating team scoping.
- How found: Inspected `server/lib/access.js` and compared with README role table ("manager - every lead in their team"). `leadScope()` returned `1 = 1` for both admin and manager.
- Root cause: Role check treated `manager` the same as `admin` (`role === 'admin' || role === 'manager' => 1=1`), so managers were not constrained to `leads.team`.
- Fix: Split manager from admin in `server/lib/access.js`: admin keeps full access; manager is scoped to `leads.team = ?` (their team); member rule unchanged.
- Tests: Added `test/access.test.js` asserting a sales manager sees only sales-team leads while an admin still sees all teams. Fails before fix, passes after.
- Risk/notes: Minimal, isolated change to access predicate. Member behavior unchanged. No DB changes.

## Bug 5 - Notes empty after DB migration
- Symptom: After the latest DB migration, notes on every lead showed up empty in the UI/API.
- How found: Inspected migrations and read path. `003_notes_content.sql` added `content` then ran `UPDATE notes SET content = body WHERE content IS NOT NULL` (backwards condition). `GET /api/leads/:id` selects `notes.content AS text`, while seed/legacy rows had `body` populated and `content` NULL. Reproduced by applying 001-003, inserting a legacy body-only note, then reading via API (text was null).
- Root cause: Migration 003's backfill condition was inverted (`WHERE content IS NOT NULL` instead of `IS NULL`), so no existing rows were copied from `body` to `content`. New notes were unaffected because POST inserts both columns.
- Fix: Added new migration `server/migrations/004_backfill_notes_content.sql` to backfill `content = body` where `content IS NULL`. Did **not** edit migration 003 (already applied in production per README).
- Tests: Added `test/notes_migration.test.js` that simulates prod history (001-003 applied, legacy body-only note exists), runs pending migrations, then asserts the note text is returned by API. Fails before 004, passes after.
- Risk/notes: Forward-only, idempotent backfill (`WHERE content IS NULL`). Safe for prod where 003 already ran. No code-path change.

## Bug 6 - Duplicate thank-you messages and duplicate leads
- Symptom: Some enquiries produced two thank-you emails and two identical leads in the list (reported for mobile users on slow connections tapping Send more than once).
- How found: Inspected `POST /api/leads` in `server/app.js`, `web/src/EnquiryForm.jsx`, and `001_init.sql`. The form generated a `submission_id` UUID but the API never deduped on it; `leads.submission_id` had no uniqueness constraint. API also sent the thank-you mail before inserting the row, so duplicate requests sent duplicate mails and inserted duplicate rows.
- Root cause: No idempotency/deduplication for enquiry submissions: `submission_id` was carried but unenforced (no unique index, no lookup), and the handler was not safe for retries/double-submits.
- Fix: Added `005_unique_submission_id.sql` (partial unique index on `submission_id` when not null). Made `POST /api/leads` idempotent: return existing lead for a known `submission_id` (and catch unique-constraint races); insert then send thank-you mail only for a newly created lead. Added small frontend guard in `EnquiryForm.jsx` (`sending` state + disabled submit) to prevent double-tap resubmits.
- Tests: Added `test/dedupe.test.js` posting the same `submission_id` twice; asserts one lead row, one outbox email, same returned id. Fails before fix, passes after.
- Risk/notes: Partial unique index allows multiple NULL `submission_id` rows (legacy/API callers without id). Mail is sent after successful insert (prevents duplicates; rare mail failure leaves a stored lead but retry is idempotent and will not resend). No existing migration edited.
