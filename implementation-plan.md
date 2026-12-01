# Implementation Plan: Volunteer Scheduling (React + Neon)

## 1. What the brief is really asking

The hidden requirements matter more than the headline features:

- **Rules live on the server, and mostly in the database.** Double-booking, overfilling and rewriting history must be impossible even under concurrent requests.
- **Fill state is derived, never stored.** Only `Closed` is real state. Open, Partially Filled and Filled are computed from the active signup count against the headcount.
- **History is the hardest requirement.** Fill-state changes must be logged with old and new values at write time, and the log must be tamper-proof.
- **Alert re-appearance is a data-modelling puzzle.** Design it so it falls out of the data rather than needing special-case code.
- **Graders will interview you on decisions.** Docs and commits are scored as much as the app.

## 2. Stack

| Layer | Choice | Why |
|---|---|---|
| Frontend | Vite + React + TypeScript, React Router, TanStack Query, Recharts | TanStack Query suits server-side pagination, filtering and cache invalidation |
| API | Node + TypeScript with Hono or Express, Zod validation | Thin and explicit; business rules sit in a service layer, not in route handlers |
| DB access | Kysely or Drizzle plus hand-written SQL for the shift list and dashboard | Those queries are aggregates; an ORM would only get in the way |
| DB | Neon Postgres | Supports `btree_gist` (needed below), and branching gives a throwaway DB per test run |
| Auth | Argon2 or bcrypt, JWT in an httpOnly cookie | Stateless, which suits serverless |
| Tests | Vitest + Supertest against a Neon branch | Real Postgres, so the constraints are actually tested |
| Hosting | Vercel (SPA) + Render (API) + Neon | Free tiers; Vercel rewrites `/api/*` to Render so cookies stay same-origin |

Neon specifics:

- Use the **pooled** connection string for the API and the **direct** one for migrations.
- Transaction-scoped locks (`FOR UPDATE`, `pg_advisory_xact_lock`) work fine through the pooler.
- Neon autosuspends and Render sleeps, so note the slow first load in `SUBMISSION.md`.

## 3. Core design decisions (put these in `decisions.md`)

### Time model

- Store `starts_at` and `ends_at` as `timestamptz` (UTC), computed from date, start time and duration in one configured org timezone.
- "This week" means Monday to Sunday in that timezone.
- Overlap uses half-open ranges, so back-to-back shifts are allowed.

### Fill state

- Compute it in SQL:
  `CASE WHEN closed_at IS NOT NULL THEN 'closed' WHEN n=0 THEN 'open' WHEN n<required THEN 'partial' ELSE 'filled' END`
- Filtering and sorting by fill state use the same expression, so it runs on the server.
- Each state change is also written as an event in the same transaction as the signup, so the history is faithful.

### Signups

- Keep a `status` of `active` or `cancelled` rather than deleting rows, so cancellations stay auditable.
- Enforce the invariants in the database:
  - Partial unique index on `(shift_id, volunteer_id) WHERE status='active'`.
  - **Exclusion constraint** on `(volunteer_id WITH =, time_range WITH &&) WHERE status='active'`, with the shift's time range copied onto the signup. This is a deliberate denormalisation. It makes cross-program overlap impossible even with two parallel requests.
- Headcount can't be a constraint, so do signup in a transaction that locks the shift row (`SELECT ... FOR UPDATE`), re-counts, inserts, then logs the events.

### Append-only timeline

- A `shift_events` table with a trigger that raises on `UPDATE` or `DELETE`.
- Optionally use a separate DB role with `INSERT`/`SELECT` only.
- Notes are just events of type `note`. There is no edit endpoint.

### Alerts (no mutation needed)

- A shift is understaffed if `starts_at` is in `(now, now+3d]`, its program is not archived, its shift is not deleted, and its state is open or partial.
- Store global dismissals in `alert_dismissals(shift_id PK, dismissed_by, dismissed_at)` and upsert on dismiss (`ON CONFLICT (shift_id) DO UPDATE`) so reappeared alerts can be dismissed again cleanly.
- An alert is visible if there is no dismissal, or if a `state_changed` event from `filled` to a lower state exists after `dismissed_at`.
- This satisfies the "alert returns" rule using only the audit log.
- Volunteers only see alerts for programs they belong to; only coordinators can dismiss alerts. The nav badge counts the visible alerts for the current user.

### Shift deletion

Soft-delete with `deleted_at` so events survive, and hide the shift everywhere (search, dashboard, alerts, CSV). In the same transaction, cancel any active signups on that shift (recording `cancelled_at`, `cancelled_by`, and `shift_events` entries) so the exclusion constraint on `signups` does not block volunteers from signing up for another shift at that time. (Document the alternative—forbidding deletion of shifts with active signups—in `decisions.md`.)

### Shift edits that could break invariants

- Reject lowering the headcount below the active signup count. If lowering it to equal the active count transitions the shift from `partial` to `filled`, log the `state_changed` event.
- Reject time changes that create a volunteer overlap. If a time change succeeds, update `signups.time_range` for all `active` signups on that shift in the same transaction so the exclusion constraint stays in sync.
- Raising the headcount re-derives state and logs a transition.

### Closing

Allowed only after `ends_at`. Closed shifts reject signups, cancellations and edits, and the rejection message says why.

### Archived programs

Hidden from default program lists, default shift search, and alerts; reject new signups; keep all shifts and history. Restoring brings everything back.

### Visibility & membership

- Volunteers query through `program_members`. Non-members get 404 rather than 403, so program existence isn't leaked.
- Dashboard breakdowns and alerts are scoped to member programs for volunteers.
- Removing a volunteer from a program: reject removal if they hold upcoming (`ends_at > now`) active signups in that program, forcing the coordinator to cancel or reassign them explicitly (safer in production than silent auto-cancellation).

### Recurring schedule

- Add a unique index on `(program_id, starts_at) WHERE deleted_at IS NULL`, then insert with `ON CONFLICT DO NOTHING RETURNING`.
- Holiday dates are checked before insert, so a date that is both a holiday and an existing shift reports `holiday`.
- Duplicates are detected by the database, not by a pre-check race.
- Response: `{created: [...], skipped: [{date, reason: "holiday"|"already_exists"}]}`.
- Cap the date range and support `dryRun` for a preview.
- Test across a DST boundary.

### Roster CSV

`LEFT JOIN` from `program_members` to `users` and `signups` (`status = 'active'` on non-deleted shifts) so every member appears (including 0-hour members) with total hours, and escape formula-injection characters (`=`, `+`, `-`, `@`).

### Shift search sorting

Sorting by `date` orders by `(starts_at AT TIME ZONE org_tz)::date, starts_at`; sorting by `start_time` orders by `(starts_at AT TIME ZONE org_tz)::time, starts_at` so time-of-day sorting works intuitively across dates.

## 4. Schema sketch

```
users(id, email unique, password_hash, name, role)
programs(id, name, description, archived_at)
program_members(program_id, user_id)            -- PK(program_id,user_id), M:N
shifts(id, program_id, starts_at, duration_min, ends_at, location,
       required_headcount CHECK >0, closed_at, deleted_at)
signups(id, shift_id, volunteer_id, status, time_range, created_by,
        created_at, cancelled_at, cancelled_by)
shift_events(id, shift_id, type, actor_id, old_state, new_state,
             subject_user_id, note, created_at)  -- append-only
alert_dismissals(shift_id PK, dismissed_by, dismissed_at)
```

Indexes:

- `shifts(program_id, starts_at)`
- `signups(shift_id) WHERE status='active'`
- A trigram index on program name and location if search is slow

**At 100x the data**, the first thing to break is the live count join in the list and dashboard queries. The mitigation is a cached `active_count` kept in sync under the same row lock. Say this in `schema.md` rather than building it now.

## 5. Verifiable business outcomes

Each row maps to an automated test run against a Neon branch. Treat this table as your definition of done.

| # | Outcome | Verification |
|---|---|---|
| G1 | Volunteer calling a coordinator-only endpoint (create program or shift, add member, cancel another's signup) gets 403 | API test per endpoint, using a volunteer token |
| G1 | Volunteer list returns only their member programs | Seed 2 programs, 1 membership, assert the response |
| G2 | Archive then restore keeps all shifts and signups intact | Compare row counts before and after |
| G3 | Shift requires date, start, duration, location and headcount > 0 | Validation tests, including a DB `CHECK` |
| G4 | 0 signups is Open, 1 of 3 is Partial, 3 of 3 is Filled | Table-driven test |
| G4 | No endpoint accepts a state value | Attempt to set state via PATCH; it is ignored or rejected |
| G4 | Signup on a Filled or Closed shift is rejected with a reason | Assert the status code and message |
| G4 | **10 parallel signups on a headcount-3 shift: exactly 3 succeed** | Concurrency test |
| G4 | Overlapping shift for the same volunteer is rejected, including across programs and in parallel | Sequential and parallel tests; back-to-back allowed |
| G4 | Cancel lowers the count and re-derives state; the volunteer can cancel only their own, while a coordinator can sign up or cancel any member volunteer | Test both |
| G4 | Soft-deleting a shift cancels active signups and frees the volunteer's time window; editing a shift's time syncs `signups.time_range` | Scenario tests |
| G4 | Close before `ends_at` is rejected; after close, signup and cancel are rejected | Time-controlled test (inject the clock) |
| G5 | Non-member signup is rejected (even when attempted by a coordinator); removing a member with upcoming active signups is rejected; membership is M:N | Test |
| G6 | `q`, `program`, `state`, `date`, `sort` and `page` all execute in SQL; the response carries `total` | Assert on the SQL (or a query count) and check `total` against a seeded dataset |
| G6 | A volunteer never sees non-member shifts in search | Test |
| G7 | 8-week Tue/Thu pattern with 1 holiday returns the correct created and skipped lists | Fixed fixture; re-running reports everything as `already_exists` |
| G7 | CSV hours match the sum of active signups, and cancelled ones are excluded | Fixture |
| G8 | Dashboard numbers match a hand-computed fixture; the 8-week chart is zero-filled | Fixture |
| G9 | Timeline contains create, every state transition (old to new), signup and cancel with actor, and notes | Run a scenario and assert the exact event sequence |
| G9 | `UPDATE` or `DELETE` on `shift_events` fails, including as a coordinator and via raw SQL | Direct DB test |
| G10 | A shift 2 days out that is Open or Partial appears with the right badge count; one 5 days out does not | Test |
| G10 | After dismissal it disappears; after a Filled to Partial cancellation inside 3 days it returns, and can be dismissed again | Scenario test |
| G10 | A signup then cancel that never reached Filled does not resurrect a dismissed alert | Edge-case test; document the choice |

## 6. Build order (about 12h, six sessions)

1. **Walking skeleton plus deploy (2h).** Repo, Vite app, API with a health check, Neon connected, deployed on all three hosts. Fix hosting problems now, not on day 7. Write the first draft of `architecture.md`.
2. **Schema, auth and roles (2h).** Migrations with constraints and the append-only trigger, login, role middleware, seed script. Tests for G1.
3. **Programs, membership and shifts (2h).** CRUD, archive, visibility rules. Tests for G2, G3 and G5.
4. **Signup lifecycle and timeline (2.5h).** The riskiest piece, so it comes early. Transactions, locking, events, close. Tests for G4 and G9, including the concurrency tests.
5. **Search list and dashboard (1.5h).** G6 and G8, the SQL-heavy work.
6. **Recurring schedule, CSV, alerts and polish (2h).** G7 and G10, then final seed data and a deploy check. Finish `schema.md`, `plan.md`, `decisions.md`, `ai-prompts.md` and `SUBMISSION.md`.

Habits that score points:

- Commit after each meaningful step: migration, then service, then test, then UI.
- Write `decisions.md` entries and AI prompts as you go.
- Record estimated against actual time per session in `plan.md`.
- Log at least one reversed decision. Likely candidates are storing fill state versus deriving it, and deleting versus soft-deleting shifts.

## 7. Cut list if time runs short

Cut in this order:

1. Dashboard chart polish
2. Trigram search index
3. Dry-run preview
4. UI polish on alerts

Never cut server enforcement, concurrency safety, the append-only history, or the docs. Per the brief, fewer goals done properly beats ten half-done.

## 8. Skip the stretch ideas

Mention in `architecture.md` under "what I decided not to build" that you skipped all of them, and why.
