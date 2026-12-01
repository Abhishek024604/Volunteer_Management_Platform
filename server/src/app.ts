import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import type { Pool } from 'pg';
import { type ClockFn, env, systemClock } from './config.js';
import { errorHandler } from './middleware/error.js';
import { createAlertsRouter } from './routes/alerts.js';
import { createAuthRouter } from './routes/auth.js';
import { createDashboardRouter } from './routes/dashboard.js';
import { createProgramsRouter } from './routes/programs.js';
import { createShiftsRouter } from './routes/shifts.js';
import { createVolunteersRouter } from './routes/volunteers.js';

export interface AppOptions {
  pool: Pool;
  orgTimezone?: string;
  clock?: ClockFn;
}

export function createApp({ pool, orgTimezone = env.ORG_TIMEZONE, clock = systemClock }: AppOptions) {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(',').map((s) => s.trim()),
      credentials: true,
    })
  );
  app.use(express.json());
  app.use(cookieParser());

  app.get('/api/health', async (_req, res, next) => {
    try {
      await pool.query('SELECT 1');
      res.json({ status: 'ok', timezone: orgTimezone });
    } catch (err) {
      next(err);
    }
  });

  app.use('/api/auth', createAuthRouter(pool));
  app.use('/api/dashboard', createDashboardRouter(pool, orgTimezone, clock));
  app.use('/api/programs', createProgramsRouter(pool, orgTimezone));
  app.use('/api/shifts', createShiftsRouter(pool, orgTimezone, clock));
  app.use('/api/alerts', createAlertsRouter(pool, clock));
  app.use('/api/volunteers', createVolunteersRouter(pool));

  app.use(errorHandler);
  return app;
}
