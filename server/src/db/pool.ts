import { Pool, PoolClient } from 'pg';
import { env } from '../config.js';

export function createPool(connectionString?: string): Pool {
  const url = connectionString || env.DATABASE_URL;
  if (!url) {
    throw new Error('DATABASE_URL is required to connect to PostgreSQL');
  }
  const isLocal = url.includes('localhost') || url.includes('127.0.0.1');
  return new Pool({
    connectionString: url,
    ssl: isLocal ? false : { rejectUnauthorized: false },
  });
}

export async function withTransaction<T>(
  pool: Pool,
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
