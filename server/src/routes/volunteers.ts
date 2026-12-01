import { Router } from 'express';
import type { Pool } from 'pg';
import { requireAuth, requireRole } from '../middleware/auth.js';

export function createVolunteersRouter(pool: Pool): Router {
  const router = Router();
  router.use(requireAuth, requireRole('coordinator'));

  router.get('/', async (_req, res, next) => {
    try {
      const result = await pool.query(
        `SELECT u.id, u.name, u.email, u.role, u.created_at,
                COALESCE(
                  (SELECT json_agg(json_build_object('id', p.id, 'name', p.name) ORDER BY p.name)
                   FROM program_members pm
                   JOIN programs p ON p.id = pm.program_id
                   WHERE pm.user_id = u.id AND p.archived_at IS NULL),
                  '[]'::json
                ) AS programs,
                (SELECT COUNT(*)::int
                 FROM signups sg
                 JOIN shifts s ON s.id = sg.shift_id
                 JOIN programs p ON p.id = s.program_id
                 WHERE sg.volunteer_id = u.id
                   AND sg.status = 'active'
                   AND s.deleted_at IS NULL
                   AND p.archived_at IS NULL
                   AND s.ends_at > now()) AS upcoming_shifts,
                (SELECT COALESCE(SUM(s.duration_min), 0)::int
                 FROM signups sg
                 JOIN shifts s ON s.id = sg.shift_id
                 WHERE sg.volunteer_id = u.id
                   AND sg.status = 'active'
                   AND s.deleted_at IS NULL) AS total_minutes
         FROM users u
         WHERE u.role = 'volunteer'
         ORDER BY u.name ASC`
      );
      res.json({ volunteers: result.rows });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
