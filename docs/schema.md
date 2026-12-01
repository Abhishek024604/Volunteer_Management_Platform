# Schema

## Tables, columns, and types (`server/src/db/migrations/001_init.sql`)
- **`users`**: `id UUID PK`, `email TEXT UNIQUE NOT NULL`, `password_hash TEXT NOT NULL`, `name TEXT NOT NULL`, `role TEXT NOT NULL CHECK (role IN ('coordinator', 'volunteer'))`, `created_at TIMESTAMPTZ NOT NULL`.
- **`programs`**: `id UUID PK`, `name TEXT NOT NULL`, `description TEXT NOT NULL`, `archived_at TIMESTAMPTZ NULL`, `created_at TIMESTAMPTZ NOT NULL`, `updated_at TIMESTAMPTZ NOT NULL`.
- **`program_members`**: `program_id UUID FK -> programs(id)`, `user_id UUID FK -> users(id)`, `joined_at TIMESTAMPTZ NOT NULL`, `PRIMARY KEY (program_id, user_id)`.
- **`shifts`**: `id UUID PK`, `program_id UUID FK -> programs(id)`, `title TEXT NOT NULL`, `starts_at TIMESTAMPTZ NOT NULL`, `duration_min INTEGER NOT NULL CHECK (> 0)`, `ends_at TIMESTAMPTZ NOT NULL CHECK (ends_at > starts_at)`, `location TEXT NOT NULL`, `required_headcount INTEGER NOT NULL CHECK (> 0)`, `closed_at TIMESTAMPTZ NULL`, `deleted_at TIMESTAMPTZ NULL`, `created_at TIMESTAMPTZ NOT NULL`, `updated_at TIMESTAMPTZ NOT NULL`. Unique index `uq_shifts_program_starts_active` on `(program_id, starts_at) WHERE deleted_at IS NULL`.
- **`signups`**: `id UUID PK`, `shift_id UUID FK -> shifts(id)`, `volunteer_id UUID FK -> users(id)`, `status TEXT CHECK ('active' | 'cancelled')`, `time_range TSTZRANGE NOT NULL`, `created_by UUID FK -> users(id)`, `created_at TIMESTAMPTZ NOT NULL`, `cancelled_at TIMESTAMPTZ NULL`, `cancelled_by UUID FK -> users(id)`. Partial unique index on `(shift_id, volunteer_id) WHERE status = 'active'`, plus `EXCLUDE USING gist (volunteer_id WITH =, time_range WITH &&) WHERE (status = 'active')`.
- **`shift_events`**: `id BIGSERIAL PK`, `shift_id UUID FK -> shifts(id)`, `type TEXT NOT NULL`, `actor_id UUID FK -> users(id)`, `old_state TEXT NULL`, `new_state TEXT NULL`, `subject_user_id UUID NULL`, `note TEXT NULL`, `created_at TIMESTAMPTZ NOT NULL`. Protected by `BEFORE UPDATE OR DELETE` trigger `trg_shift_events_no_update_delete`.
- **`alert_dismissals`**: `shift_id UUID PK FK -> shifts(id)`, `dismissed_by UUID FK -> users(id)`, `dismissed_at TIMESTAMPTZ NOT NULL`.

## Relationships
- **One-to-many**: `programs -> shifts`, `shifts -> signups`, `shifts -> shift_events`, `users -> signups` (as `volunteer_id`, `created_by`, `cancelled_by`), `shifts -> alert_dismissals` (1-to-0..1).
- **Many-to-many**: `users <-> programs` via `program_members`.

## Database vs. application constraints
- **Enforced in PostgreSQL**: unique emails, valid roles, positive headcounts/durations, `ends_at > starts_at`, no duplicate active shift signups, no overlapping active signups for the same volunteer across programs (`btree_gist` exclusion constraint), recurring shift deduplication (`ON CONFLICT`), and append-only `shift_events` immutability (`BEFORE UPDATE OR DELETE` trigger). These must hold even under concurrent transactions or direct SQL access.
- **Enforced in application transactions**: role authorization (`coordinator` vs `volunteer`), program membership check before signup, headcount capacity cap under `SELECT ... FOR UPDATE`, closing only after `ends_at`, and blocking lowering `required_headcount` below current active signups. Postgres `CHECK` constraints cannot span rows across tables cleanly without custom triggers, whereas a row lock on `shifts` makes capacity enforcement straightforward and serializable per shift.

## Deliberate denormalisation
- **`signups.time_range` (`TSTZRANGE`)**: Copied from `shifts(starts_at, ends_at)` onto each `signups` row so Postgres can enforce the cross-program volunteer overlap `EXCLUDE USING gist` constraint directly on `signups`. When a shift's time is edited in `updateShift`, `signups.time_range` for active signups on that shift is updated in the same transaction.

## What would break first at 100x the data
- The live `GROUP BY shift_id` count CTE joined into `GET /api/shifts`, `GET /api/dashboard`, and `GET /api/alerts`, along with `ILIKE '%q%'` sequential scans on `programs.name` and `shifts.location`.
- **Mitigation**: Maintain a cached `active_count` column on `shifts` updated inside the existing `FOR UPDATE` signup/cancel transactions, and add `pg_trgm` GIN indexes on `programs(name)` and `shifts(location, title)`.
