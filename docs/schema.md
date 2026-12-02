# Schema

Defined in `server/src/db/migrations/001_init.sql` (requires `CREATE EXTENSION IF NOT EXISTS btree_gist`).

## Tables, columns, and types

### `users`
| Column | Type | Nullable | Default / Constraints |
|--------|------|----------|-----------------------|
| `id` | `UUID` | No | `PRIMARY KEY`, `DEFAULT gen_random_uuid()` |
| `email` | `TEXT` | No | `UNIQUE` |
| `password_hash` | `TEXT` | No | — |
| `name` | `TEXT` | No | `CHECK (length(trim(name)) > 0)` |
| `role` | `TEXT` | No | `CHECK (role IN ('coordinator', 'volunteer'))` |
| `created_at` | `TIMESTAMPTZ` | No | `DEFAULT now()` |

### `programs`
| Column | Type | Nullable | Default / Constraints |
|--------|------|----------|-----------------------|
| `id` | `UUID` | No | `PRIMARY KEY`, `DEFAULT gen_random_uuid()` |
| `name` | `TEXT` | No | `CHECK (length(trim(name)) > 0)` |
| `description` | `TEXT` | No | `DEFAULT ''` |
| `archived_at` | `TIMESTAMPTZ` | Yes | Soft-archive timestamp |
| `created_at` | `TIMESTAMPTZ` | No | `DEFAULT now()` |
| `updated_at` | `TIMESTAMPTZ` | No | `DEFAULT now()` |

### `program_members`
| Column | Type | Nullable | Default / Constraints |
|--------|------|----------|-----------------------|
| `program_id` | `UUID` | No | `PRIMARY KEY` (composite), `REFERENCES programs(id) ON DELETE CASCADE` |
| `user_id` | `UUID` | No | `PRIMARY KEY` (composite), `REFERENCES users(id) ON DELETE CASCADE` |
| `joined_at` | `TIMESTAMPTZ` | No | `DEFAULT now()` |

### `shifts`
| Column | Type | Nullable | Default / Constraints |
|--------|------|----------|-----------------------|
| `id` | `UUID` | No | `PRIMARY KEY`, `DEFAULT gen_random_uuid()` |
| `program_id` | `UUID` | No | `REFERENCES programs(id) ON DELETE CASCADE` |
| `title` | `TEXT` | No | `DEFAULT ''` |
| `starts_at` | `TIMESTAMPTZ` | No | — |
| `duration_min` | `INTEGER` | No | `CHECK (duration_min > 0)` |
| `ends_at` | `TIMESTAMPTZ` | No | `CHECK (ends_at > starts_at)` |
| `location` | `TEXT` | No | `CHECK (length(trim(location)) > 0)` |
| `required_headcount` | `INTEGER` | No | `CHECK (required_headcount > 0)` |
| `closed_at` | `TIMESTAMPTZ` | Yes | — |
| `deleted_at` | `TIMESTAMPTZ` | Yes | Soft-delete timestamp |
| `created_at` | `TIMESTAMPTZ` | No | `DEFAULT now()` |
| `updated_at` | `TIMESTAMPTZ` | No | `DEFAULT now()` |

- **Indexes:**
  - `uq_shifts_program_starts_active`: `UNIQUE (program_id, starts_at) WHERE deleted_at IS NULL`
  - `idx_shifts_program_starts`: `(program_id, starts_at) WHERE deleted_at IS NULL`

### `signups`
| Column | Type | Nullable | Default / Constraints |
|--------|------|----------|-----------------------|
| `id` | `UUID` | No | `PRIMARY KEY`, `DEFAULT gen_random_uuid()` |
| `shift_id` | `UUID` | No | `REFERENCES shifts(id) ON DELETE CASCADE` |
| `volunteer_id` | `UUID` | No | `REFERENCES users(id) ON DELETE CASCADE` |
| `status` | `TEXT` | No | `DEFAULT 'active'`, `CHECK (status IN ('active', 'cancelled'))` |
| `time_range` | `TSTZRANGE` | No | Half-open `[starts_at, ends_at)` range |
| `created_by` | `UUID` | No | `REFERENCES users(id)` |
| `created_at` | `TIMESTAMPTZ` | No | `DEFAULT now()` |
| `cancelled_at` | `TIMESTAMPTZ` | Yes | — |
| `cancelled_by` | `UUID` | Yes | `REFERENCES users(id)` |

- **Indexes & Constraints:**
  - `uq_signups_active_shift_vol`: `UNIQUE (shift_id, volunteer_id) WHERE status = 'active'`
  - `idx_signups_shift_active`: `(shift_id) WHERE status = 'active'`
  - `excl_signups_volunteer_time_overlap`: `EXCLUDE USING gist (volunteer_id WITH =, time_range WITH &&) WHERE (status = 'active')`

### `shift_events`
| Column | Type | Nullable | Default / Constraints |
|--------|------|----------|-----------------------|
| `id` | `BIGSERIAL` | No | `PRIMARY KEY` |
| `shift_id` | `UUID` | No | `REFERENCES shifts(id) ON DELETE CASCADE` |
| `type` | `TEXT` | No | `CHECK (type IN ('created', 'state_changed', 'signup', 'cancelled', 'note', 'closed', 'edited', 'deleted'))` |
| `actor_id` | `UUID` | No | `REFERENCES users(id)` |
| `old_state` | `TEXT` | Yes | `CHECK (old_state IS NULL OR old_state IN ('open', 'partial', 'filled', 'closed'))` |
| `new_state` | `TEXT` | Yes | `CHECK (new_state IS NULL OR new_state IN ('open', 'partial', 'filled', 'closed'))` |
| `subject_user_id` | `UUID` | Yes | `REFERENCES users(id)` |
| `note` | `TEXT` | Yes | — |
| `created_at` | `TIMESTAMPTZ` | No | `DEFAULT now()` |

- **Indexes & Triggers:**
  - `idx_shift_events_shift_id`: `(shift_id, id)`
  - `trg_shift_events_no_update_delete`: `BEFORE UPDATE OR DELETE` trigger executing `prevent_shift_events_mutation()`

### `alert_dismissals`
| Column | Type | Nullable | Default / Constraints |
|--------|------|----------|-----------------------|
| `shift_id` | `UUID` | No | `PRIMARY KEY`, `REFERENCES shifts(id) ON DELETE CASCADE` |
| `dismissed_by` | `UUID` | No | `REFERENCES users(id)` |
| `dismissed_at` | `TIMESTAMPTZ` | No | `DEFAULT now()` |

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
