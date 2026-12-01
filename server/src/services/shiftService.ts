import type { Pool, PoolClient } from 'pg';
import { withTransaction } from '../db/pool.js';
import type { AuthUser } from '../middleware/auth.js';
import { AppError } from '../middleware/error.js';
import { deriveFillState, fillStateSql, type FillState, parseOrgDateTime } from './fillState.js';

export interface CreateShiftInput {
  programId: string;
  title?: string;
  date: string; // YYYY-MM-DD in org timezone
  startTime: string; // HH:mm in org timezone
  durationMin: number;
  location: string;
  requiredHeadcount: number;
}

export interface UpdateShiftInput {
  title?: string;
  date?: string;
  startTime?: string;
  durationMin?: number;
  location?: string;
  requiredHeadcount?: number;
}

async function lockShiftForUpdate(client: PoolClient, shiftId: string) {
  const res = await client.query<{
    id: string;
    program_id: string;
    title: string;
    starts_at: Date;
    duration_min: number;
    ends_at: Date;
    location: string;
    required_headcount: number;
    closed_at: Date | null;
    deleted_at: Date | null;
    archived_at: Date | null;
    program_name: string;
  }>(
    `SELECT s.id, s.program_id, s.title, s.starts_at, s.duration_min, s.ends_at,
            s.location, s.required_headcount, s.closed_at, s.deleted_at,
            p.archived_at, p.name AS program_name
     FROM shifts s
     JOIN programs p ON p.id = s.program_id
     WHERE s.id = $1 AND s.deleted_at IS NULL
     FOR UPDATE OF s`,
    [shiftId]
  );
  if (res.rows.length === 0) {
    throw new AppError(404, 'Shift not found.');
  }
  return res.rows[0];
}

async function countActiveSignups(client: PoolClient, shiftId: string): Promise<number> {
  const res = await client.query<{ cnt: string }>(
    `SELECT COUNT(*)::text AS cnt FROM signups WHERE shift_id = $1 AND status = 'active'`,
    [shiftId]
  );
  return parseInt(res.rows[0].cnt, 10);
}

async function isProgramMember(client: PoolClient, programId: string, userId: string): Promise<boolean> {
  const res = await client.query(
    `SELECT 1 FROM program_members WHERE program_id = $1 AND user_id = $2`,
    [programId, userId]
  );
  return res.rows.length > 0;
}

async function insertShiftEvent(
  client: PoolClient,
  params: {
    shiftId: string;
    type: 'created' | 'state_changed' | 'signup' | 'cancelled' | 'note' | 'closed' | 'edited' | 'deleted';
    actorId: string;
    oldState?: FillState | null;
    newState?: FillState | null;
    subjectUserId?: string | null;
    note?: string | null;
    createdAt?: Date;
  }
) {
  await client.query(
    `INSERT INTO shift_events (shift_id, type, actor_id, old_state, new_state, subject_user_id, note, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      params.shiftId,
      params.type,
      params.actorId,
      params.oldState ?? null,
      params.newState ?? null,
      params.subjectUserId ?? null,
      params.note ?? null,
      params.createdAt ?? new Date(),
    ]
  );
}

export async function createShift(
  pool: Pool,
  actor: AuthUser,
  input: CreateShiftInput,
  orgTimezone: string
) {
  const startsAt = parseOrgDateTime(input.date, input.startTime, orgTimezone);
  const endsAt = new Date(startsAt.getTime() + input.durationMin * 60_000);

  return withTransaction(pool, async (client) => {
    const progRes = await client.query<{ id: string; archived_at: Date | null }>(
      `SELECT id, archived_at FROM programs WHERE id = $1`,
      [input.programId]
    );
    if (progRes.rows.length === 0) {
      throw new AppError(404, 'Program not found.');
    }
    if (progRes.rows[0].archived_at !== null) {
      throw new AppError(409, 'Cannot create a shift inside an archived program.');
    }

    const insertRes = await client.query<{ id: string }>(
      `INSERT INTO shifts (program_id, title, starts_at, duration_min, ends_at, location, required_headcount)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id`,
      [
        input.programId,
        (input.title ?? '').trim(),
        startsAt,
        input.durationMin,
        endsAt,
        input.location.trim(),
        input.requiredHeadcount,
      ]
    );

    const shiftId = insertRes.rows[0].id;
    await insertShiftEvent(client, {
      shiftId,
      type: 'created',
      actorId: actor.id,
      newState: 'open',
      note: `Required headcount: ${input.requiredHeadcount} at ${input.location.trim()}`,
    });

    return { id: shiftId };
  });
}

export async function updateShift(
  pool: Pool,
  shiftId: string,
  actor: AuthUser,
  input: UpdateShiftInput,
  orgTimezone: string
) {
  return withTransaction(pool, async (client) => {
    const shift = await lockShiftForUpdate(client, shiftId);
    if (shift.closed_at !== null) {
      throw new AppError(409, 'Cannot edit a closed shift.');
    }

    const activeCount = await countActiveSignups(client, shiftId);
    const prevState = deriveFillState(shift.closed_at, activeCount, shift.required_headcount);

    const nextReq = input.requiredHeadcount ?? shift.required_headcount;
    if (nextReq < activeCount) {
      throw new AppError(
        422,
        `Cannot lower required headcount to ${nextReq} below the ${activeCount} active signup(s).`
      );
    }

    const nextDuration = input.durationMin ?? shift.duration_min;
    let nextStartsAt = shift.starts_at;
    if (input.date && input.startTime) {
      nextStartsAt = parseOrgDateTime(input.date, input.startTime, orgTimezone);
    } else if (input.date || input.startTime) {
      // Derive missing piece from existing starts_at in org timezone
      const { DateTime } = await import('luxon');
      const existingLocal = DateTime.fromJSDate(shift.starts_at, { zone: orgTimezone });
      const d = input.date ?? existingLocal.toISODate()!;
      const t = input.startTime ?? existingLocal.toFormat('HH:mm');
      nextStartsAt = parseOrgDateTime(d, t, orgTimezone);
    }
    const nextEndsAt = new Date(nextStartsAt.getTime() + nextDuration * 60_000);
    const nextLocation = input.location !== undefined ? input.location.trim() : shift.location;
    const nextTitle = input.title !== undefined ? input.title.trim() : shift.title;

    await client.query(
      `UPDATE shifts
       SET title = $2,
           starts_at = $3,
           duration_min = $4,
           ends_at = $5,
           location = $6,
           required_headcount = $7,
           updated_at = now()
       WHERE id = $1`,
      [shiftId, nextTitle, nextStartsAt, nextDuration, nextEndsAt, nextLocation, nextReq]
    );

    // Keep denormalized signups.time_range synchronized so the exclusion constraint
    // rejects time edits that would create an overlap for any signed-up volunteer.
    if (
      nextStartsAt.getTime() !== shift.starts_at.getTime() ||
      nextEndsAt.getTime() !== shift.ends_at.getTime()
    ) {
      await client.query(
        `UPDATE signups
         SET time_range = tstzrange($2, $3, '[)')
         WHERE shift_id = $1 AND status = 'active'`,
        [shiftId, nextStartsAt, nextEndsAt]
      );
    }

    await insertShiftEvent(client, {
      shiftId,
      type: 'edited',
      actorId: actor.id,
      note: `Updated shift (${nextLocation}, headcount ${nextReq})`,
    });

    const nextState = deriveFillState(shift.closed_at, activeCount, nextReq);
    if (nextState !== prevState) {
      await insertShiftEvent(client, {
        shiftId,
        type: 'state_changed',
        actorId: actor.id,
        oldState: prevState,
        newState: nextState,
      });
    }

    return { id: shiftId, fillState: nextState };
  });
}

export async function deleteShift(pool: Pool, shiftId: string, actor: AuthUser) {
  return withTransaction(pool, async (client) => {
    const shift = await lockShiftForUpdate(client, shiftId);
    if (shift.closed_at !== null) {
      throw new AppError(409, 'Cannot delete a closed shift.');
    }

    // Cancel active signups in the same transaction so the exclusion constraint
    // does not block volunteers from signing up for another shift at this time.
    const cancelled = await client.query<{ volunteer_id: string }>(
      `UPDATE signups
       SET status = 'cancelled', cancelled_at = now(), cancelled_by = $2
       WHERE shift_id = $1 AND status = 'active'
       RETURNING volunteer_id`,
      [shiftId, actor.id]
    );

    for (const row of cancelled.rows) {
      await insertShiftEvent(client, {
        shiftId,
        type: 'cancelled',
        actorId: actor.id,
        subjectUserId: row.volunteer_id,
        note: 'Cancelled automatically when shift was deleted',
      });
    }

    await client.query(
      `UPDATE shifts SET deleted_at = now(), updated_at = now() WHERE id = $1`,
      [shiftId]
    );

    await insertShiftEvent(client, {
      shiftId,
      type: 'deleted',
      actorId: actor.id,
      note: 'Shift soft-deleted',
    });

    return { deleted: true };
  });
}

export async function createSignup(
  pool: Pool,
  shiftId: string,
  actor: AuthUser,
  targetVolunteerId?: string,
  now: Date = new Date()
) {
  const volunteerId = targetVolunteerId ?? actor.id;
  if (actor.role === 'volunteer' && volunteerId !== actor.id) {
    throw new AppError(403, 'Volunteers can only sign up for themselves.');
  }

  return withTransaction(pool, async (client) => {
    const shift = await lockShiftForUpdate(client, shiftId);

    const member = await isProgramMember(client, shift.program_id, volunteerId);
    if (!member) {
      if (actor.role === 'volunteer') {
        throw new AppError(404, 'Shift not found.');
      }
      throw new AppError(
        422,
        'Volunteer must belong to this program before they can be signed up for its shifts.'
      );
    }

    if (shift.archived_at !== null) {
      throw new AppError(409, 'Cannot sign up for a shift in an archived program.');
    }
    if (shift.closed_at !== null) {
      throw new AppError(409, 'Cannot sign up: this shift is closed.');
    }

    const activeCount = await countActiveSignups(client, shiftId);
    const prevState = deriveFillState(shift.closed_at, activeCount, shift.required_headcount);
    if (prevState === 'filled') {
      throw new AppError(409, 'Cannot sign up: this shift is already filled.');
    }

    const insertSignupRes = await client.query<{ id: string }>(
      `INSERT INTO signups (shift_id, volunteer_id, status, time_range, created_by, created_at)
       VALUES ($1, $2, 'active', tstzrange($3, $4, '[)'), $5, $6)
       RETURNING id`,
      [shiftId, volunteerId, shift.starts_at, shift.ends_at, actor.id, now]
    );

    await insertShiftEvent(client, {
      shiftId,
      type: 'signup',
      actorId: actor.id,
      subjectUserId: volunteerId,
      createdAt: now,
    });

    const nextCount = activeCount + 1;
    const nextState = deriveFillState(shift.closed_at, nextCount, shift.required_headcount);
    if (nextState !== prevState) {
      await insertShiftEvent(client, {
        shiftId,
        type: 'state_changed',
        actorId: actor.id,
        oldState: prevState,
        newState: nextState,
        createdAt: now,
      });
    }

    return {
      signupId: insertSignupRes.rows[0].id,
      fillState: nextState,
      activeSignups: nextCount,
    };
  });
}

export async function cancelSignup(
  pool: Pool,
  shiftId: string,
  actor: AuthUser,
  targetVolunteerId?: string,
  now: Date = new Date()
) {
  const volunteerId = targetVolunteerId ?? actor.id;
  if (actor.role === 'volunteer' && volunteerId !== actor.id) {
    throw new AppError(403, 'Volunteers can only cancel their own signups.');
  }

  return withTransaction(pool, async (client) => {
    const shift = await lockShiftForUpdate(client, shiftId);

    if (actor.role === 'volunteer') {
      const member = await isProgramMember(client, shift.program_id, actor.id);
      if (!member) {
        throw new AppError(404, 'Shift not found.');
      }
    }

    if (shift.closed_at !== null) {
      throw new AppError(409, 'Cannot cancel signup: this shift is closed.');
    }

    const activeCount = await countActiveSignups(client, shiftId);
    const prevState = deriveFillState(shift.closed_at, activeCount, shift.required_headcount);

    const upd = await client.query<{ id: string }>(
      `UPDATE signups
       SET status = 'cancelled', cancelled_at = $4, cancelled_by = $3
       WHERE shift_id = $1 AND volunteer_id = $2 AND status = 'active'
       RETURNING id`,
      [shiftId, volunteerId, actor.id, now]
    );
    if (upd.rows.length === 0) {
      throw new AppError(404, 'Active signup not found for this shift.');
    }

    await insertShiftEvent(client, {
      shiftId,
      type: 'cancelled',
      actorId: actor.id,
      subjectUserId: volunteerId,
      createdAt: now,
    });

    const nextCount = activeCount - 1;
    const nextState = deriveFillState(shift.closed_at, nextCount, shift.required_headcount);
    if (nextState !== prevState) {
      await insertShiftEvent(client, {
        shiftId,
        type: 'state_changed',
        actorId: actor.id,
        oldState: prevState,
        newState: nextState,
        createdAt: now,
      });
    }

    return {
      cancelled: true,
      fillState: nextState,
      activeSignups: nextCount,
    };
  });
}

export async function closeShift(pool: Pool, shiftId: string, actor: AuthUser, now: Date) {
  return withTransaction(pool, async (client) => {
    const shift = await lockShiftForUpdate(client, shiftId);
    if (shift.closed_at !== null) {
      throw new AppError(409, 'Shift is already closed.');
    }
    if (now.getTime() < shift.ends_at.getTime()) {
      throw new AppError(
        409,
        'Cannot close shift before its scheduled end time has passed.'
      );
    }

    const activeCount = await countActiveSignups(client, shiftId);
    const prevState = deriveFillState(null, activeCount, shift.required_headcount);

    await client.query(
      `UPDATE shifts SET closed_at = $2, updated_at = now() WHERE id = $1`,
      [shiftId, now]
    );

    await insertShiftEvent(client, {
      shiftId,
      type: 'closed',
      actorId: actor.id,
      note: 'Shift closed after scheduled end time',
      createdAt: now,
    });

    await insertShiftEvent(client, {
      shiftId,
      type: 'state_changed',
      actorId: actor.id,
      oldState: prevState,
      newState: 'closed',
      createdAt: now,
    });

    return { closed: true, fillState: 'closed' as FillState };
  });
}

export async function addShiftNote(
  pool: Pool,
  shiftId: string,
  actor: AuthUser,
  note: string
) {
  const trimmed = note.trim();
  if (!trimmed) {
    throw new AppError(400, 'Note cannot be empty.');
  }

  return withTransaction(pool, async (client) => {
    await lockShiftForUpdate(client, shiftId);
    await insertShiftEvent(client, {
      shiftId,
      type: 'note',
      actorId: actor.id,
      note: trimmed,
    });
    return { added: true };
  });
}

export async function getShiftDetail(pool: Pool, shiftId: string, user: AuthUser) {
  const shiftRes = await pool.query<{
    id: string;
    program_id: string;
    program_name: string;
    program_archived_at: Date | null;
    title: string;
    starts_at: Date;
    duration_min: number;
    ends_at: Date;
    location: string;
    required_headcount: number;
    closed_at: Date | null;
    active_count: number;
    fill_state: FillState;
  }>(
    `SELECT s.id, s.program_id, p.name AS program_name, p.archived_at AS program_archived_at,
            s.title, s.starts_at, s.duration_min, s.ends_at, s.location,
            s.required_headcount, s.closed_at,
            COALESCE(sc.active_count, 0)::int AS active_count,
            ${fillStateSql()} AS fill_state
     FROM shifts s
     JOIN programs p ON p.id = s.program_id
     LEFT JOIN (
       SELECT shift_id, COUNT(*)::int AS active_count
       FROM signups
       WHERE status = 'active'
       GROUP BY shift_id
     ) sc ON sc.shift_id = s.id
     WHERE s.id = $1 AND s.deleted_at IS NULL`,
    [shiftId]
  );

  if (shiftRes.rows.length === 0) {
    throw new AppError(404, 'Shift not found.');
  }

  const shift = shiftRes.rows[0];

  if (user.role === 'volunteer') {
    const memberRes = await pool.query(
      `SELECT 1 FROM program_members WHERE program_id = $1 AND user_id = $2`,
      [shift.program_id, user.id]
    );
    if (memberRes.rows.length === 0) {
      throw new AppError(404, 'Shift not found.');
    }
  }

  const signupsRes = await pool.query<{
    id: string;
    volunteer_id: string;
    volunteer_name: string;
    volunteer_email: string;
    created_by: string;
    created_by_name: string;
    created_at: Date;
  }>(
    `SELECT sg.id, sg.volunteer_id, u.name AS volunteer_name, u.email AS volunteer_email,
            sg.created_by, cb.name AS created_by_name, sg.created_at
     FROM signups sg
     JOIN users u ON u.id = sg.volunteer_id
     JOIN users cb ON cb.id = sg.created_by
     WHERE sg.shift_id = $1 AND sg.status = 'active'
     ORDER BY sg.created_at ASC`,
    [shiftId]
  );

  const eventsRes = await pool.query<{
    id: string;
    type: string;
    actor_id: string;
    actor_name: string;
    old_state: FillState | null;
    new_state: FillState | null;
    subject_user_id: string | null;
    subject_user_name: string | null;
    note: string | null;
    created_at: Date;
  }>(
    `SELECT e.id::text, e.type, e.actor_id, a.name AS actor_name,
            e.old_state, e.new_state, e.subject_user_id, su.name AS subject_user_name,
            e.note, e.created_at
     FROM shift_events e
     JOIN users a ON a.id = e.actor_id
     LEFT JOIN users su ON su.id = e.subject_user_id
     WHERE e.shift_id = $1
     ORDER BY e.id DESC`,
    [shiftId]
  );

  return {
    ...shift,
    is_signed_up: signupsRes.rows.some((r) => r.volunteer_id === user.id),
    signups: signupsRes.rows,
    events: eventsRes.rows,
  };
}
