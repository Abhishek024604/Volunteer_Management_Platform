import { DateTime } from 'luxon';
import type { Pool } from 'pg';
import { withTransaction } from '../db/pool.js';
import type { AuthUser } from '../middleware/auth.js';
import { AppError } from '../middleware/error.js';

export interface RecurringScheduleInput {
  programId: string;
  title?: string;
  dayOfWeek: number; // 1 = Monday .. 7 = Sunday (ISO weekday)
  startTime: string; // HH:mm
  durationMin: number;
  location: string;
  requiredHeadcount: number;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  holidays?: string[]; // YYYY-MM-DD
  dryRun?: boolean;
}

export interface RecurringResult {
  created: Array<{ id?: string; date: string; startsAt: string }>;
  skipped: Array<{ date: string; reason: 'holiday' | 'already_exists' }>;
}

export async function generateRecurringShifts(
  pool: Pool,
  actor: AuthUser,
  input: RecurringScheduleInput,
  orgTimezone: string
): Promise<RecurringResult> {
  const start = DateTime.fromISO(input.startDate, { zone: orgTimezone }).startOf('day');
  const end = DateTime.fromISO(input.endDate, { zone: orgTimezone }).startOf('day');
  if (!start.isValid || !end.isValid || end < start) {
    throw new AppError(400, 'Invalid startDate/endDate range.');
  }
  const diffDays = end.diff(start, 'days').days;
  if (diffDays > 366) {
    throw new AppError(400, 'Date range cannot exceed 366 days.');
  }

  const holidaySet = new Set((input.holidays ?? []).map((h) => h.trim()));
  const [hourStr, minStr] = input.startTime.split(':');
  const hour = Number(hourStr);
  const minute = Number(minStr);
  if (!Number.isInteger(hour) || !Number.isInteger(minute) || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    throw new AppError(400, 'Invalid startTime; expected HH:mm.');
  }

  // Advance to first matching ISO weekday (1=Mon .. 7=Sun)
  let cursor = start;
  const delta = (input.dayOfWeek - cursor.weekday + 7) % 7;
  cursor = cursor.plus({ days: delta });

  const candidates: Array<{ date: string; startsAt: Date; endsAt: Date }> = [];
  const skipped: RecurringResult['skipped'] = [];

  while (cursor <= end) {
    const isoDate = cursor.toISODate()!;
    if (holidaySet.has(isoDate)) {
      skipped.push({ date: isoDate, reason: 'holiday' });
    } else {
      const localDt = cursor.set({ hour, minute, second: 0, millisecond: 0 });
      const startsAt = localDt.toUTC().toJSDate();
      const endsAt = new Date(startsAt.getTime() + input.durationMin * 60_000);
      candidates.push({ date: isoDate, startsAt, endsAt });
    }
    cursor = cursor.plus({ weeks: 1 });
  }

  if (input.dryRun) {
    const progRes = await pool.query(`SELECT archived_at FROM programs WHERE id = $1`, [input.programId]);
    if (progRes.rows.length === 0) throw new AppError(404, 'Program not found.');
    if (progRes.rows[0].archived_at !== null) {
      throw new AppError(409, 'Cannot generate shifts in an archived program.');
    }

    const existingRes = await pool.query<{ starts_at: Date }>(
      `SELECT starts_at FROM shifts WHERE program_id = $1 AND deleted_at IS NULL AND starts_at = ANY($2::timestamptz[])`,
      [input.programId, candidates.map((c) => c.startsAt)]
    );
    const existingSet = new Set(existingRes.rows.map((r) => r.starts_at.toISOString()));
    const created: RecurringResult['created'] = [];
    for (const c of candidates) {
      if (existingSet.has(c.startsAt.toISOString())) {
        skipped.push({ date: c.date, reason: 'already_exists' });
      } else {
        created.push({ date: c.date, startsAt: c.startsAt.toISOString() });
      }
    }
    skipped.sort((a, b) => a.date.localeCompare(b.date));
    return { created, skipped };
  }

  return withTransaction(pool, async (client) => {
    const progRes = await client.query<{ archived_at: Date | null }>(
      `SELECT archived_at FROM programs WHERE id = $1`,
      [input.programId]
    );
    if (progRes.rows.length === 0) throw new AppError(404, 'Program not found.');
    if (progRes.rows[0].archived_at !== null) {
      throw new AppError(409, 'Cannot generate shifts in an archived program.');
    }

    const created: RecurringResult['created'] = [];
    for (const c of candidates) {
      const ins = await client.query<{ id: string }>(
        `INSERT INTO shifts (program_id, title, starts_at, duration_min, ends_at, location, required_headcount)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (program_id, starts_at) WHERE deleted_at IS NULL
         DO NOTHING
         RETURNING id`,
        [
          input.programId,
          (input.title ?? '').trim(),
          c.startsAt,
          input.durationMin,
          c.endsAt,
          input.location.trim(),
          input.requiredHeadcount,
        ]
      );

      if (ins.rows.length === 0) {
        skipped.push({ date: c.date, reason: 'already_exists' });
      } else {
        const shiftId = ins.rows[0].id;
        await client.query(
          `INSERT INTO shift_events (shift_id, type, actor_id, new_state, note)
           VALUES ($1, 'created', $2, 'open', $3)`,
          [shiftId, actor.id, `Recurring shift (${c.date}) at ${input.location.trim()}`]
        );
        created.push({ id: shiftId, date: c.date, startsAt: c.startsAt.toISOString() });
      }
    }

    skipped.sort((a, b) => a.date.localeCompare(b.date));
    return { created, skipped };
  });
}

function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function exportProgramRosterCsv(pool: Pool, programId: string): Promise<string> {
  const progCheck = await pool.query(`SELECT id FROM programs WHERE id = $1`, [programId]);
  if (progCheck.rows.length === 0) {
    throw new AppError(404, 'Program not found.');
  }

  const res = await pool.query<{
    name: string;
    email: string;
    total_minutes: number;
    signup_count: number;
  }>(
    `SELECT u.name,
            u.email,
            COALESCE(SUM(s.duration_min) FILTER (WHERE sg.status = 'active' AND s.deleted_at IS NULL), 0)::int AS total_minutes,
            COUNT(sg.id) FILTER (WHERE sg.status = 'active' AND s.deleted_at IS NULL)::int AS signup_count
     FROM program_members pm
     JOIN users u ON u.id = pm.user_id
     LEFT JOIN signups sg ON sg.volunteer_id = u.id AND sg.status = 'active'
     LEFT JOIN shifts s ON s.id = sg.shift_id AND s.program_id = pm.program_id AND s.deleted_at IS NULL
     WHERE pm.program_id = $1
     GROUP BY u.id, u.name, u.email
     ORDER BY u.name ASC`,
    [programId]
  );

  const lines = ['volunteer_name,email,active_signups,total_hours'];
  for (const row of res.rows) {
    const hours = (row.total_minutes / 60).toFixed(2);
    lines.push(
      [
        escapeCsvCell(row.name),
        escapeCsvCell(row.email),
        String(row.signup_count),
        hours,
      ].join(',')
    );
  }
  return lines.join('\n');
}
