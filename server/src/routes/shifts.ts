import { Router } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { ClockFn } from '../config.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { AppError } from '../middleware/error.js';
import { fillStateSql } from '../services/fillState.js';
import {
  addShiftNote,
  cancelSignup,
  closeShift,
  createShift,
  createSignup,
  deleteShift,
  getShiftDetail,
  updateShift,
} from '../services/shiftService.js';

const CreateShiftSchema = z
  .object({
    programId: z.string().uuid(),
    title: z.string().trim().max(120).optional(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD'),
    startTime: z.string().regex(/^\d{2}:\d{2}$/, 'Expected HH:mm'),
    durationMin: z.coerce.number().int().positive('Duration must be greater than 0'),
    location: z.string().trim().min(1, 'Location is required').max(200),
    requiredHeadcount: z.coerce.number().int().positive('Required headcount must be greater than 0'),
  })
  .strict();

const UpdateShiftSchema = z
  .object({
    title: z.string().trim().max(120).optional(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    startTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
    durationMin: z.coerce.number().int().positive().optional(),
    location: z.string().trim().min(1).max(200).optional(),
    requiredHeadcount: z.coerce.number().int().positive().optional(),
  })
  .strict();

const SignupBodySchema = z.object({
  volunteerId: z.string().uuid().optional(),
});

const NoteBodySchema = z.object({
  note: z.string().trim().min(1, 'Note cannot be empty').max(2000),
});

export function createShiftsRouter(pool: Pool, orgTimezone: string, clock: ClockFn): Router {
  const router = Router();
  router.use(requireAuth);

  // Goal 6: Server-side search, filtering, sorting, and pagination
  router.get('/', async (req, res, next) => {
    try {
      const user = req.user!;
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      const programId = typeof req.query.program === 'string' && req.query.program !== 'all' ? req.query.program : '';
      const state = typeof req.query.state === 'string' && req.query.state !== 'all' ? req.query.state : '';
      const date = typeof req.query.date === 'string' ? req.query.date.trim() : '';
      const startDate = typeof req.query.startDate === 'string' ? req.query.startDate.trim() : '';
      const endDate = typeof req.query.endDate === 'string' ? req.query.endDate.trim() : '';
      const mine = req.query.mine === 'true';
      const sort = typeof req.query.sort === 'string' ? req.query.sort : 'date';
      const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
      const pageSize = Math.min(100, Math.max(1, parseInt(String(req.query.pageSize || '20'), 10) || 20));
      const offset = (page - 1) * pageSize;

      const params: unknown[] = [orgTimezone, user.id];
      const where: string[] = ['s.deleted_at IS NULL', 'p.archived_at IS NULL'];

      if (user.role === 'volunteer') {
        where.push(
          `EXISTS (SELECT 1 FROM program_members pm WHERE pm.program_id = s.program_id AND pm.user_id = $2)`
        );
      }

      if (q) {
        params.push(`%${q}%`);
        const idx = params.length;
        where.push(`(p.name ILIKE $${idx} OR s.location ILIKE $${idx} OR s.title ILIKE $${idx})`);
      }

      if (programId) {
        if (!z.string().uuid().safeParse(programId).success) {
          throw new AppError(400, 'Invalid program filter.');
        }
        params.push(programId);
        where.push(`s.program_id = $${params.length}`);
      }

      if (date) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
          throw new AppError(400, 'Invalid date filter; expected YYYY-MM-DD.');
        }
        params.push(date);
        where.push(`(s.starts_at AT TIME ZONE $1)::date = $${params.length}::date`);
      } else if (startDate && endDate) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
          throw new AppError(400, 'Invalid startDate/endDate; expected YYYY-MM-DD.');
        }
        params.push(startDate, endDate);
        where.push(
          `(s.starts_at AT TIME ZONE $1)::date BETWEEN $${params.length - 1}::date AND $${params.length}::date`
        );
      }

      if (mine) {
        where.push(
          `EXISTS (SELECT 1 FROM signups sg_me WHERE sg_me.shift_id = s.id AND sg_me.volunteer_id = $2 AND sg_me.status = 'active')`
        );
      }

      const derivedStateExpr = fillStateSql();
      if (state) {
        if (!['open', 'partial', 'filled', 'closed'].includes(state)) {
          throw new AppError(400, 'Invalid fill state filter.');
        }
        params.push(state);
        where.push(`(${derivedStateExpr}) = $${params.length}`);
      }

      let orderBy = `(s.starts_at AT TIME ZONE $1)::date ASC, s.starts_at ASC`;
      if (sort === 'start_time') {
        orderBy = `(s.starts_at AT TIME ZONE $1)::time ASC, s.starts_at ASC`;
      } else if (sort === 'fill_state') {
        orderBy = `CASE (${derivedStateExpr})
          WHEN 'open' THEN 1
          WHEN 'partial' THEN 2
          WHEN 'filled' THEN 3
          ELSE 4
        END ASC, s.starts_at ASC`;
      }

      params.push(pageSize, offset);
      const limitIdx = params.length - 1;
      const offsetIdx = params.length;

      const sql = `
        WITH active_counts AS (
          SELECT shift_id, COUNT(*)::int AS active_count
          FROM signups
          WHERE status = 'active'
          GROUP BY shift_id
        ),
        filtered AS (
          SELECT s.id, s.program_id, p.name AS program_name, s.title,
                 s.starts_at, s.duration_min, s.ends_at, s.location,
                 s.required_headcount, s.closed_at,
                 COALESCE(sc.active_count, 0)::int AS active_count,
                 (${derivedStateExpr}) AS fill_state,
                 EXISTS (
                   SELECT 1 FROM signups sg
                   WHERE sg.shift_id = s.id AND sg.volunteer_id = $2 AND sg.status = 'active'
                 ) AS is_signed_up,
                 COUNT(*) OVER()::int AS total_count
          FROM shifts s
          JOIN programs p ON p.id = s.program_id
          LEFT JOIN active_counts sc ON sc.shift_id = s.id
          WHERE ${where.join(' AND ')}
        )
        SELECT *
        FROM filtered s
        ORDER BY ${orderBy}
        LIMIT $${limitIdx} OFFSET $${offsetIdx}
      `;

      const result = await pool.query(sql, params);
      const total = result.rows.length > 0 ? result.rows[0].total_count : 0;
      const items = result.rows.map(({ total_count: _tc, ...rest }) => rest);

      res.json({
        items,
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', requireRole('coordinator'), async (req, res, next) => {
    try {
      const parsed = CreateShiftSchema.parse(req.body);
      const created = await createShift(pool, req.user!, parsed, orgTimezone);
      const detail = await getShiftDetail(pool, created.id, req.user!);
      res.status(201).json({ shift: detail });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const shiftId = String(req.params.id);
      if (!z.string().uuid().safeParse(shiftId).success) {
        throw new AppError(404, 'Shift not found.');
      }
      const shift = await getShiftDetail(pool, shiftId, req.user!);
      res.json({ shift });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', requireRole('coordinator'), async (req, res, next) => {
    try {
      const shiftId = String(req.params.id);
      const parsed = UpdateShiftSchema.parse(req.body);
      await updateShift(pool, shiftId, req.user!, parsed, orgTimezone);
      const shift = await getShiftDetail(pool, shiftId, req.user!);
      res.json({ shift });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', requireRole('coordinator'), async (req, res, next) => {
    try {
      const result = await deleteShift(pool, String(req.params.id), req.user!);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/signups', async (req, res, next) => {
    try {
      const { volunteerId } = SignupBodySchema.parse(req.body ?? {});
      const result = await createSignup(pool, String(req.params.id), req.user!, volunteerId, clock());
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id/signups', async (req, res, next) => {
    try {
      const result = await cancelSignup(pool, String(req.params.id), req.user!, undefined, clock());
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id/signups/:volunteerId', async (req, res, next) => {
    try {
      const result = await cancelSignup(
        pool,
        String(req.params.id),
        req.user!,
        String(req.params.volunteerId),
        clock()
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/close', requireRole('coordinator'), async (req, res, next) => {
    try {
      const result = await closeShift(pool, String(req.params.id), req.user!, clock());
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/notes', requireRole('coordinator'), async (req, res, next) => {
    try {
      const { note } = NoteBodySchema.parse(req.body);
      const result = await addShiftNote(pool, String(req.params.id), req.user!, note);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
