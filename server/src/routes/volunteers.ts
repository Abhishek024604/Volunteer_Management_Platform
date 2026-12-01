import bcrypt from 'bcryptjs';
import { Router } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod';
import { requireAuth, requireRole, type UserRole } from '../middleware/auth.js';
import { AppError } from '../middleware/error.js';

const RoleUpdateSchema = z.object({
  role: z.enum(['coordinator', 'volunteer']),
});

const CreateCoordinatorSchema = z
  .object({
    name: z.string().trim().min(1, 'Full name is required').max(100),
    email: z.string().trim().email('Valid email address is required').max(255),
    password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  })
  .strict();

export function createVolunteersRouter(pool: Pool): Router {
  const router = Router();
  router.use(requireAuth, requireRole('coordinator'));

  router.get('/', async (_req, res, next) => {
    try {
      const volRes = await pool.query(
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

      const coordRes = await pool.query(
        `SELECT id, name, email, role, created_at
         FROM users
         WHERE role = 'coordinator'
         ORDER BY name ASC`
      );

      res.json({
        volunteers: volRes.rows,
        coordinators: coordRes.rows,
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id/role', async (req, res, next) => {
    try {
      const targetId = String(req.params.id);
      if (!z.string().uuid().safeParse(targetId).success) {
        throw new AppError(404, 'User not found.');
      }
      if (targetId === req.user!.id) {
        throw new AppError(409, 'You cannot change your own role.');
      }

      const { role } = RoleUpdateSchema.parse(req.body);
      const upd = await pool.query<{
        id: string;
        name: string;
        email: string;
        role: UserRole;
      }>(
        `UPDATE users SET role = $2 WHERE id = $1 RETURNING id, name, email, role`,
        [targetId, role]
      );

      if (upd.rows.length === 0) {
        throw new AppError(404, 'User not found.');
      }

      res.json({ user: upd.rows[0] });
    } catch (err) {
      next(err);
    }
  });

  router.post('/coordinators', async (req, res, next) => {
    try {
      const { name, email, password } = CreateCoordinatorSchema.parse(req.body);
      const normalizedEmail = email.toLowerCase();

      const existing = await pool.query(`SELECT 1 FROM users WHERE lower(email) = $1`, [
        normalizedEmail,
      ]);
      if (existing.rows.length > 0) {
        throw new AppError(409, 'An account with this email already exists.');
      }

      const hash = await bcrypt.hash(password, 10);
      const ins = await pool.query<{
        id: string;
        name: string;
        email: string;
        role: UserRole;
        created_at: Date;
      }>(
        `INSERT INTO users (email, password_hash, name, role)
         VALUES ($1, $2, $3, 'coordinator')
         RETURNING id, name, email, role, created_at`,
        [normalizedEmail, hash, name]
      );

      res.status(201).json({ coordinator: ins.rows[0] });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
