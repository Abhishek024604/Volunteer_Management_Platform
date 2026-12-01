CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  role TEXT NOT NULL CHECK (role IN ('coordinator', 'volunteer')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS programs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  description TEXT NOT NULL DEFAULT '',
  archived_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS program_members (
  program_id UUID NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (program_id, user_id)
);

CREATE TABLE IF NOT EXISTS shifts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id UUID NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT '',
  starts_at TIMESTAMPTZ NOT NULL,
  duration_min INTEGER NOT NULL CHECK (duration_min > 0),
  ends_at TIMESTAMPTZ NOT NULL CHECK (ends_at > starts_at),
  location TEXT NOT NULL CHECK (length(trim(location)) > 0),
  required_headcount INTEGER NOT NULL CHECK (required_headcount > 0),
  closed_at TIMESTAMPTZ NULL,
  deleted_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_shifts_program_starts_active
  ON shifts (program_id, starts_at)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_shifts_program_starts
  ON shifts (program_id, starts_at)
  WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS signups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shift_id UUID NOT NULL REFERENCES shifts(id) ON DELETE CASCADE,
  volunteer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
  time_range TSTZRANGE NOT NULL,
  created_by UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  cancelled_at TIMESTAMPTZ NULL,
  cancelled_by UUID NULL REFERENCES users(id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_signups_active_shift_vol
  ON signups (shift_id, volunteer_id)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_signups_shift_active
  ON signups (shift_id)
  WHERE status = 'active';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'excl_signups_volunteer_time_overlap'
  ) THEN
    ALTER TABLE signups
      ADD CONSTRAINT excl_signups_volunteer_time_overlap
      EXCLUDE USING gist (volunteer_id WITH =, time_range WITH &&)
      WHERE (status = 'active');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS shift_events (
  id BIGSERIAL PRIMARY KEY,
  shift_id UUID NOT NULL REFERENCES shifts(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('created', 'state_changed', 'signup', 'cancelled', 'note', 'closed', 'edited', 'deleted')),
  actor_id UUID NOT NULL REFERENCES users(id),
  old_state TEXT NULL CHECK (old_state IS NULL OR old_state IN ('open', 'partial', 'filled', 'closed')),
  new_state TEXT NULL CHECK (new_state IS NULL OR new_state IN ('open', 'partial', 'filled', 'closed')),
  subject_user_id UUID NULL REFERENCES users(id),
  note TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_shift_events_shift_id
  ON shift_events (shift_id, id);

CREATE OR REPLACE FUNCTION prevent_shift_events_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'shift_events is append-only and cannot be modified or deleted';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_shift_events_no_update_delete ON shift_events;
CREATE TRIGGER trg_shift_events_no_update_delete
  BEFORE UPDATE OR DELETE ON shift_events
  FOR EACH ROW EXECUTE FUNCTION prevent_shift_events_mutation();

CREATE TABLE IF NOT EXISTS alert_dismissals (
  shift_id UUID PRIMARY KEY REFERENCES shifts(id) ON DELETE CASCADE,
  dismissed_by UUID NOT NULL REFERENCES users(id),
  dismissed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
