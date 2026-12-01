import { Router } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { AppError } from '../middleware/error.js';
import { exportProgramRosterCsv, generateRecurringShifts } from '../services/programService.js';
import { fillStateSql } from '../services/fillState.js';

const ProgramSchema = z.object({
  name: z.string().trim().min(1, 'Program name is required').max(120),
  description: z.string().trim().max(1000).default(''),
});

const MemberSchema = z.object({
  userId: z.string().uuid('Valid volunteer userId is required'),
});

const RecurringSchema = z.object({
  title: z.string().trim().max(120).optional(),
  dayOfWeek: z.coerce.number().int().min(1).max(7),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, 'Expected HH:mm'),
  durationMin: z.coerce.number().int().positive().max(1440),
  location: z.string().trim().min(1).max(200),
  requiredHeadcount: z.coerce.number().int().positive().max(500),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD'),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD'),
  holidays: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
  dryRun: z.boolean().optional(),
});

export function createProgramsRouter(pool: Pool, orgTimezone: string): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res, next) => {
    try {
      const user = req.user!;
      const showArchived = req.query.archived === 'true';

      if (user.role === 'volunteer' && showArchived) {
        res.json({ programs: [] });
        return;
      }

      const params: unknown[] = [];
      const whereParts: string[] = [];

      if (showArchived) {
        whereParts.push('p.archived_at IS NOT NULL');
      } else {
        whereParts.push('p.archived_at IS NULL');
      }

      if (user.role === 'volunteer') {
        params.push(user.id);
        whereParts.push(
          `EXISTS (SELECT 1 FROM program_members pm WHERE pm.program_id = p.id AND pm.user_id = $${params.length})`
        );
      }

      const sql = `
        SELECT p.id, p.name, p.description, p.archived_at, p.created_at,
               (SELECT COUNT(*)::int FROM shifts s WHERE s.program_id = p.id AND s.deleted_at IS NULL) AS shift_count,
               (SELECT COUNT(*)::int FROM program_members pm WHERE pm.program_id = p.id) AS member_count
        FROM programs p
        WHERE ${whereParts.join(' AND ')}
        ORDER BY p.name ASC
      `;

      const result = await pool.query(sql, params);
      res.json({ programs: result.rows });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', requireRole('coordinator'), async (req, res, next) => {
    try {
      const { name, description } = ProgramSchema.parse(req.body);
      const result = await pool.query(
        `INSERT INTO programs (name, description) VALUES ($1, $2)
         RETURNING id, name, description, archived_at, created_at`,
        [name, description]
      );
      res.status(201).json({ program: result.rows[0] });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const user = req.user!;
      const programId = req.params.id;
      if (!z.string().uuid().safeParse(programId).success) {
        throw new AppError(404, 'Program not found.');
      }

      const progRes = await pool.query<{
        id: string;
        name: string;
        description: string;
        archived_at: Date | null;
        created_at: Date;
      }>(`SELECT id, name, description, archived_at, created_at FROM programs WHERE id = $1`, [
        programId,
      ]);

      if (progRes.rows.length === 0) {
        throw new AppError(404, 'Program not found.');
      }

      const program = progRes.rows[0];
      if (user.role === 'volunteer') {
        if (program.archived_at !== null) {
          throw new AppError(404, 'Program not found.');
        }
        const memberCheck = await pool.query(
          `SELECT 1 FROM program_members WHERE program_id = $1 AND user_id = $2`,
          [programId, user.id]
        );
        if (memberCheck.rows.length === 0) {
          throw new AppError(404, 'Program not found.');
        }
      }

      const shiftsRes = await pool.query(
        `SELECT s.id, s.program_id, s.title, s.starts_at, s.duration_min, s.ends_at,
                s.location, s.required_headcount, s.closed_at,
                COALESCE(sc.active_count, 0)::int AS active_count,
                ${fillStateSql()} AS fill_state,
                EXISTS (
                  SELECT 1 FROM signups sg
                  WHERE sg.shift_id = s.id AND sg.volunteer_id = $2 AND sg.status = 'active'
                ) AS is_signed_up
         FROM shifts s
         LEFT JOIN (
           SELECT shift_id, COUNT(*)::int AS active_count
           FROM signups
           WHERE status = 'active'
           GROUP BY shift_id
         ) sc ON sc.shift_id = s.id
         WHERE s.program_id = $1 AND s.deleted_at IS NULL
         ORDER BY s.starts_at ASC`,
        [programId, user.id]
      );

      const membersRes = await pool.query(
        `SELECT u.id, u.name, u.email, pm.joined_at,
                COUNT(sg.id) FILTER (WHERE sg.status = 'active' AND s.deleted_at IS NULL AND s.ends_at > now())::int AS upcoming_signups,
                COALESCE(SUM(s.duration_min) FILTER (WHERE sg.status = 'active' AND s.deleted_at IS NULL), 0)::int AS total_minutes
         FROM program_members pm
         JOIN users u ON u.id = pm.user_id
         LEFT JOIN signups sg ON sg.volunteer_id = u.id AND sg.status = 'active'
         LEFT JOIN shifts s ON s.id = sg.shift_id AND s.program_id = pm.program_id AND s.deleted_at IS NULL
         WHERE pm.program_id = $1
         GROUP BY u.id, u.name, u.email, pm.joined_at
         ORDER BY u.name ASC`,
        [programId]
      );

      res.json({
        program,
        shifts: shiftsRes.rows,
        members: membersRes.rows,
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', requireRole('coordinator'), async (req, res, next) => {
    try {
      const data = ProgramSchema.partial().parse(req.body);
      const existing = await pool.query(
        `SELECT id, name, description FROM programs WHERE id = $1`,
        [req.params.id]
      );
      if (existing.rows.length === 0) throw new AppError(404, 'Program not found.');

      const nextName = data.name ?? existing.rows[0].name;
      const nextDesc = data.description ?? existing.rows[0].description;
      const upd = await pool.query(
        `UPDATE programs SET name = $2, description = $3, updated_at = now()
         WHERE id = $1
         RETURNING id, name, description, archived_at, created_at`,
        [req.params.id, nextName, nextDesc]
      );
      res.json({ program: upd.rows[0] });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/archive', requireRole('coordinator'), async (req, res, next) => {
    try {
      const upd = await pool.query(
        `UPDATE programs SET archived_at = COALESCE(archived_at, now()), updated_at = now()
         WHERE id = $1
         RETURNING id, name, description, archived_at`,
        [req.params.id]
      );
      if (upd.rows.length === 0) throw new AppError(404, 'Program not found.');
      res.json({ program: upd.rows[0] });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/restore', requireRole('coordinator'), async (req, res, next) => {
    try {
      const upd = await pool.query(
        `UPDATE programs SET archived_at = NULL, updated_at = now()
         WHERE id = $1
         RETURNING id, name, description, archived_at`,
        [req.params.id]
      );
      if (upd.rows.length === 0) throw new AppError(404, 'Program not found.');
      res.json({ program: upd.rows[0] });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/members', requireRole('coordinator'), async (req, res, next) => {
    try {
      const { userId } = MemberSchema.parse(req.body);
      const prog = await pool.query(`SELECT id FROM programs WHERE id = $1`, [req.params.id]);
      if (prog.rows.length === 0) throw new AppError(404, 'Program not found.');

      const usr = await pool.query(`SELECT id, role FROM users WHERE id = $1`, [userId]);
      if (usr.rows.length === 0) throw new AppError(404, 'User not found.');

      await pool.query(
        `INSERT INTO program_members (program_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [req.params.id, userId]
      );
      res.status(201).json({ added: true });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id/members/:userId', requireRole('coordinator'), async (req, res, next) => {
    try {
      const { id: programId, userId } = req.params;
      const upcoming = await pool.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt
         FROM signups sg
         JOIN shifts s ON s.id = sg.shift_id
         WHERE sg.volunteer_id = $1
           AND sg.status = 'active'
           AND s.program_id = $2
           AND s.deleted_at IS NULL
           AND s.ends_at > now()`,
        [userId, programId]
      );
      const cnt = parseInt(upcoming.rows[0].cnt, 10);
      if (cnt > 0) {
        throw new AppError(
          409,
          `Cannot remove volunteer: they hold ${cnt} upcoming active signup(s) in this program. Cancel those signups first.`
        );
      }

      const del = await pool.query(
        `DELETE FROM program_members WHERE program_id = $1 AND user_id = $2 RETURNING user_id`,
        [programId, userId]
      );
      if (del.rows.length === 0) throw new AppError(404, 'Membership not found.');
      res.json({ removed: true });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/roster.csv', requireRole('coordinator'), async (req, res, next) => {
    try {
      const programId = String(req.params.id);
      const csv = await exportProgramRosterCsv(pool, programId);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="program-${programId}-roster.csv"`);
      res.send(csv);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/recurring-shifts', requireRole('coordinator'), async (req, res, next) => {
    try {
      const programId = String(req.params.id);
      const parsed = RecurringSchema.parse(req.body);
      const result = await generateRecurringShifts(
        pool,
        req.user!,
        { ...parsed, programId },
        orgTimezone
      );
      res.status(parsed.dryRun ? 200 : 201).json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
