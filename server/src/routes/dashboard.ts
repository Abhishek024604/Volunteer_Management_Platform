import { DateTime } from 'luxon';
import { Router } from 'express';
import type { Pool } from 'pg';
import type { ClockFn } from '../config.js';
import { requireAuth } from '../middleware/auth.js';
import { fillStateSql, getOrgWeekBounds } from '../services/fillState.js';

export function createDashboardRouter(pool: Pool, orgTimezone: string, clock: ClockFn): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res, next) => {
    try {
      const user = req.user!;
      const now = clock();
      const { weekStart, weekEnd } = getOrgWeekBounds(now, orgTimezone);
      const oldestWeekStart = DateTime.fromJSDate(weekStart, { zone: orgTimezone })
        .minus({ weeks: 7 })
        .toUTC()
        .toJSDate();

      const memberFilter =
        user.role === 'volunteer'
          ? `AND EXISTS (SELECT 1 FROM program_members pm WHERE pm.program_id = p.id AND pm.user_id = $4)`
          : '';

      const baseParams: unknown[] =
        user.role === 'volunteer'
          ? [weekStart, weekEnd, orgTimezone, user.id]
          : [weekStart, weekEnd, orgTimezone];

      const derivedSql = fillStateSql();

      // Headline metrics + fill-state breakdown for this week
      const headlineRes = await pool.query<{
        shifts_this_week: number;
        open_shifts_this_week: number;
        shifts_closed_this_week: number;
        open_count: number;
        partial_count: number;
        filled_count: number;
        closed_count: number;
        total_filled_spots: number;
        total_required_spots: number;
      }>(
        `WITH active_counts AS (
           SELECT shift_id, COUNT(*)::int AS active_count
           FROM signups
           WHERE status = 'active'
           GROUP BY shift_id
         ),
         scoped_shifts AS (
           SELECT s.id, s.starts_at, s.closed_at, s.required_headcount,
                  COALESCE(sc.active_count, 0)::int AS active_count,
                  (${derivedSql}) AS fill_state
           FROM shifts s
           JOIN programs p ON p.id = s.program_id
           LEFT JOIN active_counts sc ON sc.shift_id = s.id
           WHERE s.deleted_at IS NULL
             AND p.archived_at IS NULL
             ${memberFilter}
         )
         SELECT
           COUNT(*) FILTER (WHERE starts_at >= $1 AND starts_at < $2)::int AS shifts_this_week,
           COUNT(*) FILTER (WHERE starts_at >= $1 AND starts_at < $2 AND fill_state = 'open')::int AS open_shifts_this_week,
           COUNT(*) FILTER (WHERE closed_at >= $1 AND closed_at < $2)::int AS shifts_closed_this_week,
           COUNT(*) FILTER (WHERE fill_state = 'open')::int AS open_count,
           COUNT(*) FILTER (WHERE fill_state = 'partial')::int AS partial_count,
           COUNT(*) FILTER (WHERE fill_state = 'filled')::int AS filled_count,
           COUNT(*) FILTER (WHERE fill_state = 'closed')::int AS closed_count,
           COALESCE(SUM(active_count), 0)::int AS total_filled_spots,
           COALESCE(SUM(required_headcount), 0)::int AS total_required_spots
         FROM scoped_shifts`,
        baseParams
      );

      const signupsParams: unknown[] =
        user.role === 'volunteer' ? [weekStart, weekEnd, user.id] : [weekStart, weekEnd];
      const signupsMemberFilter =
        user.role === 'volunteer'
          ? `AND EXISTS (SELECT 1 FROM program_members pm WHERE pm.program_id = p.id AND pm.user_id = $3)`
          : '';

      const signupsThisWeekRes = await pool.query<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt
         FROM signups sg
         JOIN shifts s ON s.id = sg.shift_id
         JOIN programs p ON p.id = s.program_id
         WHERE sg.status = 'active'
           AND s.deleted_at IS NULL
           AND p.archived_at IS NULL
           AND sg.created_at >= $1 AND sg.created_at < $2
           ${signupsMemberFilter}`,
        signupsParams
      );

      // Breakdown by program
      const progParams: unknown[] = user.role === 'volunteer' ? [user.id] : [];
      const progMemberFilter =
        user.role === 'volunteer'
          ? `AND EXISTS (SELECT 1 FROM program_members pm WHERE pm.program_id = p.id AND pm.user_id = $1)`
          : '';

      const byProgramRes = await pool.query(
        `WITH active_counts AS (
           SELECT shift_id, COUNT(*)::int AS active_count
           FROM signups
           WHERE status = 'active'
           GROUP BY shift_id
         )
         SELECT p.id AS program_id, p.name,
                COUNT(s.id)::int AS total_shifts,
                COUNT(s.id) FILTER (WHERE (${derivedSql}) IN ('open', 'partial'))::int AS open_partial_count,
                COUNT(s.id) FILTER (WHERE (${derivedSql}) = 'filled')::int AS filled_count,
                COUNT(s.id) FILTER (WHERE (${derivedSql}) = 'closed')::int AS closed_count,
                COALESCE(SUM(sc.active_count), 0)::int AS filled_spots,
                COALESCE(SUM(s.required_headcount), 0)::int AS required_spots
         FROM programs p
         LEFT JOIN shifts s ON s.program_id = p.id AND s.deleted_at IS NULL
         LEFT JOIN active_counts sc ON sc.shift_id = s.id
         WHERE p.archived_at IS NULL
           ${progMemberFilter}
         GROUP BY p.id, p.name
         ORDER BY p.name ASC`,
        progParams
      );

      // 8-week zero-filled signups chart
      const chartParams: unknown[] =
        user.role === 'volunteer'
          ? [oldestWeekStart, weekStart, orgTimezone, user.id]
          : [oldestWeekStart, weekStart, orgTimezone];

      const chartMemberFilter =
        user.role === 'volunteer'
          ? `AND EXISTS (SELECT 1 FROM program_members pm WHERE pm.program_id = p.id AND pm.user_id = $4)`
          : '';

      const chartRes = await pool.query<{ week_start: Date; count: number }>(
        `WITH weeks AS (
           SELECT generate_series($1::timestamptz, $2::timestamptz, interval '7 days') AS week_start
         ),
         scoped_signups AS (
           SELECT sg.created_at
           FROM signups sg
           JOIN shifts s ON s.id = sg.shift_id
           JOIN programs p ON p.id = s.program_id
           WHERE sg.status = 'active'
             AND s.deleted_at IS NULL
             AND p.archived_at IS NULL
             AND sg.created_at >= $1
             AND sg.created_at < ($2::timestamptz + interval '7 days')
             ${chartMemberFilter}
         )
         SELECT w.week_start,
                COUNT(ss.created_at)::int AS count
         FROM weeks w
         LEFT JOIN scoped_signups ss
           ON date_trunc('week', ss.created_at AT TIME ZONE $3) = date_trunc('week', w.week_start AT TIME ZONE $3)
         GROUP BY w.week_start
         ORDER BY w.week_start ASC`,
        chartParams
      );

      const h = headlineRes.rows[0];
      res.json({
        weekStart: weekStart.toISOString(),
        weekEnd: weekEnd.toISOString(),
        orgTimezone,
        headline: {
          shiftsThisWeek: h.shifts_this_week,
          openShiftsThisWeek: h.open_shifts_this_week,
          signupsThisWeek: signupsThisWeekRes.rows[0].cnt,
          shiftsClosedThisWeek: h.shifts_closed_this_week,
        },
        byFillState: {
          open: h.open_count,
          partial: h.partial_count,
          filled: h.filled_count,
          closed: h.closed_count,
          filledSpots: h.total_filled_spots,
          requiredSpots: h.total_required_spots,
        },
        byProgram: byProgramRes.rows,
        signupsByWeek: chartRes.rows.map((r) => ({
          weekStart: DateTime.fromJSDate(r.week_start, { zone: orgTimezone }).toISODate(),
          label: DateTime.fromJSDate(r.week_start, { zone: orgTimezone }).toFormat('MMM d'),
          count: r.count,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
