import bcrypt from 'bcryptjs';
import { Router } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod';
import { env } from '../config.js';
import { AUTH_COOKIE_NAME, requireAuth, signAuthToken, type UserRole } from '../middleware/auth.js';
import { AppError } from '../middleware/error.js';

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export function createAuthRouter(pool: Pool): Router {
  const router = Router();

  router.post('/login', async (req, res, next) => {
    try {
      const { email, password } = LoginSchema.parse(req.body);
      const userRes = await pool.query<{
        id: string;
        email: string;
        password_hash: string;
        name: string;
        role: UserRole;
      }>(
        `SELECT id, email, password_hash, name, role FROM users WHERE lower(email) = lower($1)`,
        [email.trim()]
      );

      if (userRes.rows.length === 0) {
        throw new AppError(401, 'Invalid email or password.');
      }

      const userRow = userRes.rows[0];
      const ok = await bcrypt.compare(password, userRow.password_hash);
      if (!ok) {
        throw new AppError(401, 'Invalid email or password.');
      }

      const user = {
        id: userRow.id,
        email: userRow.email,
        name: userRow.name,
        role: userRow.role,
      };
      const token = signAuthToken(user);

      res.cookie(AUTH_COOKIE_NAME, token, {
        httpOnly: true,
        sameSite: 'lax',
        secure: env.NODE_ENV === 'production',
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });

      res.json({ user });
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', (_req, res) => {
    res.clearCookie(AUTH_COOKIE_NAME, {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.NODE_ENV === 'production',
    });
    res.json({ ok: true });
  });

  router.get('/me', requireAuth, (req, res) => {
    res.json({ user: req.user });
  });

  return router;
}
