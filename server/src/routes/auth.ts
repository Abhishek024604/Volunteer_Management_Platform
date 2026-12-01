import bcrypt from 'bcryptjs';
import { type Response, Router } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod';
import { env } from '../config.js';
import {
  AUTH_COOKIE_NAME,
  type AuthUser,
  requireAuth,
  signAuthToken,
  type UserRole,
} from '../middleware/auth.js';
import { AppError } from '../middleware/error.js';

const LoginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

const RegisterSchema = z
  .object({
    name: z.string().trim().min(1, 'Full name is required').max(100),
    email: z.string().trim().email('Valid email address is required').max(255),
    password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  })
  .strict();

function issueSessionCookie(res: Response, user: AuthUser): void {
  const token = signAuthToken(user);
  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

export function createAuthRouter(pool: Pool): Router {
  const router = Router();

  router.post('/register', async (req, res, next) => {
    try {
      const { name, email, password } = RegisterSchema.parse(req.body);
      const normalizedEmail = email.toLowerCase();

      const existing = await pool.query(`SELECT 1 FROM users WHERE lower(email) = $1`, [
        normalizedEmail,
      ]);
      if (existing.rows.length > 0) {
        throw new AppError(409, 'An account with this email already exists.');
      }

      const passwordHash = await bcrypt.hash(password, 10);
      const inserted = await pool.query<{
        id: string;
        email: string;
        name: string;
        role: UserRole;
      }>(
        `INSERT INTO users (email, password_hash, name, role)
         VALUES ($1, $2, $3, 'volunteer')
         RETURNING id, email, name, role`,
        [normalizedEmail, passwordHash, name]
      );

      const user: AuthUser = inserted.rows[0];
      issueSessionCookie(res, user);
      res.status(201).json({ user });
    } catch (err) {
      next(err);
    }
  });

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
        [email]
      );

      if (userRes.rows.length === 0) {
        throw new AppError(401, 'Invalid email or password.');
      }

      const userRow = userRes.rows[0];
      const ok = await bcrypt.compare(password, userRow.password_hash);
      if (!ok) {
        throw new AppError(401, 'Invalid email or password.');
      }

      const user: AuthUser = {
        id: userRow.id,
        email: userRow.email,
        name: userRow.name,
        role: userRow.role,
      };
      issueSessionCookie(res, user);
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

  router.get('/me', requireAuth, async (req, res, next) => {
    try {
      const userRes = await pool.query<{
        id: string;
        email: string;
        name: string;
        role: UserRole;
      }>(`SELECT id, email, name, role FROM users WHERE id = $1`, [req.user!.id]);

      if (userRes.rows.length === 0) {
        throw new AppError(401, 'Session user not found.');
      }

      const freshUser = userRes.rows[0];
      if (freshUser.role !== req.user!.role) {
        issueSessionCookie(res, freshUser);
      }
      res.json({ user: freshUser });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
