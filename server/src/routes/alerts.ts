import { Router } from 'express';
import type { Pool } from 'pg';
import type { ClockFn } from '../config.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { AppError } from '../middleware/error.js';
import { fillStateSql } from '../services/fillState.js';

export function createAlertsRouter(pool: Pool, clock: ClockFn): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res, next) => {
    try {
      const user = req.user!;
      const now = clock();
      const windowEnd = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);

      const params: unknown[] = [now, windowEnd];
      let memberFilter = '';
      if (user.role === 'volunteer') {
        params.push(user.id);
        memberFilter = `AND EXISTS (SELECT 1 FROM program_members pm WHERE pm.program_id = s.program_id AND pm.user_id = $${params.length})`;
      }

      const derivedSql = fillStateSql();

      const activeRes = await pool.query(
        `WITH active_counts AS (
           SELECT shift_id, COUNT(*)::int AS active_count
           FROM signups
           WHERE status = 'active'
           GROUP BY shift_id
         )
         SELECT s.id, s.program_id, p.name AS program_name, s.title,
                s.starts_at, s.ends_at, s.duration_min, s.location,
                s.required_headcount,
                COALESCE(sc.active_count, 0)::int AS active_count,
                (${derivedSql}) AS fill_state,
                ad.dismissed_at,
                EXISTS (
                  SELECT 1 FROM shift_events se
                  WHERE se.shift_id = s.id
                    AND se.type = 'state_changed'
                    AND se.old_state = 'filled'
                    AND se.new_state IN ('open', 'partial')
                    AND ad.dismissed_at IS NOT NULL
                    AND se.created_at > ad.dismissed_at
                ) AS reappeared
         FROM shifts s
         JOIN programs p ON p.id = s.program_id
         LEFT JOIN active_counts sc ON sc.shift_id = s.id
         LEFT JOIN alert_dismissals ad ON ad.shift_id = s.id
         WHERE s.deleted_at IS NULL
           AND p.archived_at IS NULL
           AND s.starts_at > $1
           AND s.starts_at <= $2
           AND (${derivedSql}) IN ('open', 'partial')
           ${memberFilter}
           AND (
             ad.shift_id IS NULL
             OR EXISTS (
               SELECT 1 FROM shift_events se
               WHERE se.shift_id = s.id
                 AND se.type = 'state_changed'
                 AND se.old_state = 'filled'
                 AND se.new_state IN ('open', 'partial')
                 AND se.created_at > ad.dismissed_at
             )
           )
         ORDER BY s.starts_at ASC`,
        params
      );

      let dismissed: unknown[] = [];
      if (user.role === 'coordinator') {
        const disRes = await pool.query(
          `WITH active_counts AS (
             SELECT shift_id, COUNT(*)::int AS active_count
             FROM signups
             WHERE status = 'active'
             GROUP BY shift_id
           )
           SELECT s.id, s.program_id, p.name AS program_name, s.title,
                  s.starts_at, s.ends_at, s.location, s.required_headcount,
                  COALESCE(sc.active_count, 0)::int AS active_count,
                  (${derivedSql}) AS fill_state,
                  ad.dismissed_at, u.name AS dismissed_by_name
           FROM alert_dismissals ad
           JOIN shifts s ON s.id = ad.shift_id
           JOIN programs p ON p.id = s.program_id
           JOIN users u ON u.id = ad.dismissed_by
           LEFT JOIN active_counts sc ON sc.shift_id = s.id
           WHERE s.deleted_at IS NULL
             AND p.archived_at IS NULL
             AND s.starts_at > $1
             AND s.starts_at <= $2
             AND NOT EXISTS (
               SELECT 1 FROM shift_events se
               WHERE se.shift_id = s.id
                 AND se.type = 'state_changed'
                 AND se.old_state = 'filled'
                 AND se.new_state IN ('open', 'partial')
                 AND se.created_at > ad.dismissed_at
             )
           ORDER BY s.starts_at ASC`,
          [now, windowEnd]
        );
        dismissed = disRes.rows;
      }

      res.json({
        alerts: activeRes.rows,
        dismissed,
        count: activeRes.rows.length,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:shiftId/dismiss', requireRole('coordinator'), async (req, res, next) => {
    try {
      const shiftCheck = await pool.query(
        `SELECT s.id FROM shifts s
         JOIN programs p ON p.id = s.program_id
         WHERE s.id = $1 AND s.deleted_at IS NULL AND p.archived_at IS NULL`,
        [req.params.shiftId]
      );
      if (shiftCheck.rows.length === 0) {
        throw new AppError(404, 'Shift not found.');
      }

      const now = clock();
      await pool.query(
        `INSERT INTO alert_dismissals (shift_id, dismissed_by, dismissed_at)
         VALUES ($1, $2, $3)
         ON CONFLICT (shift_id) DO UPDATE
         SET dismissed_by = EXCLUDED.dismissed_by,
             dismissed_at = EXCLUDED.dismissed_at`,
        [req.params.shiftId, req.user!.id, now]
      );
      res.json({ dismissed: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
