import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';

export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({ error: err.message });
    return;
  }

  if (err instanceof ZodError) {
    const first = err.errors[0];
    const msg = first ? `${first.path.join('.') || 'input'}: ${first.message}` : 'Validation error';
    res.status(400).json({ error: msg });
    return;
  }

  // Postgres constraint errors mapped cleanly
  const pgErr = err as { code?: string; constraint?: string; message?: string };
  if (pgErr?.code === '23P01' || pgErr?.constraint === 'excl_signups_volunteer_time_overlap') {
    res.status(409).json({
      error: 'Shift overlaps an existing active signup for this volunteer.',
    });
    return;
  }
  if (pgErr?.code === '23505') {
    if (pgErr.constraint === 'uq_signups_active_shift_vol') {
      res.status(409).json({ error: 'Volunteer is already signed up for this shift.' });
      return;
    }
    res.status(409).json({ error: 'Resource already exists.' });
    return;
  }
  if (pgErr?.code === '23514') {
    res.status(400).json({ error: 'Database constraint violation: invalid field value.' });
    return;
  }

  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
}
