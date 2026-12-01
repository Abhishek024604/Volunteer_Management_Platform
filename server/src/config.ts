import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ path: '../.env' });
dotenv.config();

const EnvSchema = z.object({
  DATABASE_URL: z.string().optional(),
  DIRECT_URL: z.string().optional(),
  JWT_SECRET: z.string().min(8).default('harbor-dev-secret-change-in-production-12345'),
  ORG_TIMEZONE: z.string().default('America/Chicago'),
  PORT: z.coerce.number().int().positive().default(3001),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  NODE_ENV: z.string().default('development'),
});

export const env = EnvSchema.parse(process.env);

export type ClockFn = () => Date;
export const systemClock: ClockFn = () => new Date();
