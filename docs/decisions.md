# Decisions

## Decision 1 — Derived fill state vs. stored status column
- **Chose:** Store only `closed_at TIMESTAMPTZ` on `shifts` and derive `open`, `partial`, `filled`, and `closed` in SQL (`fillStateSql()`) from active signup count vs. `required_headcount`.
- **Rejected:** Storing a mutable `status` column updated on every signup, cancel, and headcount edit.
- **Why:** A stored status column can drift out of sync with `signups` if any code path misses an update. Computing it from source data guarantees consistency in shift lists, filters, sorting, and dashboards, while still emitting explicit `state_changed` events to `shift_events` inside the write transactions.
- **Later reversed:** Initially I considered keeping a cached `active_count` column on `shifts` from day one for faster list queries, then reversed that and removed it from the initial schema to eliminate dual-write complexity until 100x scale requires it.

## Decision 2 — Postgres `btree_gist` exclusion constraint with denormalised `time_range`
- **Chose:** Copy the shift's `[starts_at, ends_at)` range onto `signups.time_range` (`TSTZRANGE`) and enforce `EXCLUDE USING gist (volunteer_id WITH =, time_range WITH &&) WHERE (status = 'active')` in Postgres.
- **Rejected:** Application-level `SELECT` overlap checks before `INSERT`.
- **Why:** Application pre-checks suffer from TOCTOU race conditions when a volunteer submits two overlapping signups concurrently across different programs. An exclusion constraint enforces non-overlap atomically inside Postgres, and half-open `[)` ranges naturally allow back-to-back shifts.

## Decision 3 — Soft-deleting shifts with cascading active signup cancellation
- **Chose:** Soft-delete shifts (`deleted_at = now()`) while cancelling any `active` signups on that shift in the same transaction.
- **Rejected:** Hard-deleting shifts (which would destroy `shift_events` audit history) or soft-deleting shifts without cancelling their signups.
- **Why:** Preserves the immutable `shift_events` history while ensuring a volunteer's `excl_signups_volunteer_time_overlap` constraint does not keep blocking them from signing up for another shift during a deleted shift's time slot.

## Decision 4 — Alert reappearance derived from `alert_dismissals` + `shift_events`
- **Chose:** Store global dismissals in `alert_dismissals(shift_id PK, dismissed_by, dismissed_at)` using `ON CONFLICT (shift_id) DO UPDATE`, and treat an alert as visible when no dismissal exists OR a `state_changed` event from `filled` to `open`/`partial` occurred after `dismissed_at`.
- **Rejected:** Mutating/deleting dismissal rows inside the cancellation handler or adding a `resurrected` boolean on `shifts`.
- **Why:** Deriving reappearance from the append-only audit log prevents coupling the signup cancellation path to alert state and naturally handles repeated dismiss/resurface cycles.

## Decision 5 — Blocking member removal when upcoming active signups exist
- **Chose:** Reject `DELETE /api/programs/:id/members/:userId` with `409 Conflict` if the volunteer holds upcoming (`ends_at > now()`) active signups in that program.
- **Rejected:** Silently auto-cancelling all future signups when removing a volunteer from a program.
- **Why:** In real volunteer operations, silently dropping a confirmed shift creates unstaffed surprises; forcing the coordinator to explicitly cancel or reassign upcoming shifts keeps accountability clear in `shift_events`.

## Decision 6 — Return `404` instead of `403` to non-member volunteers on program/shift detail
- **Chose:** Return `404 Not Found` when a volunteer requests a specific program or shift outside their `program_members` memberships.
- **Rejected:** Returning `403 Forbidden` for valid non-member UUIDs.
- **Why:** Aligns with Goal 1 (*"only see programs they belong to"*) and avoids leaking whether a hidden or archived program ID exists.

## Decision 7 — Direct parameterized SQL (`pg`) vs. an ORM
- **Chose:** Use `pg` directly with typed `client.query<T>(...)` calls, explicit `withTransaction` helpers, and Zod validation at route boundaries.
- **Rejected:** Prisma, Drizzle, or TypeORM.
- **Why:** Core invariants rely on PostgreSQL-specific constructs (`btree_gist`, `TSTZRANGE` exclusion constraints, partial unique indexes, `BEFORE UPDATE OR DELETE` PL/pgSQL triggers, `SELECT ... FOR UPDATE OF s`, SQL-derived `fillStateSql()`, and `ON CONFLICT DO NOTHING`) that ORMs either cannot model natively or still push into raw SQL. Across only 7 tables, direct SQL avoids ORM schema-drift/codegen overhead and keeps query plans and transaction boundaries explicit.
