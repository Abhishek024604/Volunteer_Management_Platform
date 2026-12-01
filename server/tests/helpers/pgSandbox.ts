import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { Pool } from 'pg';
import { runMigrations } from '../../src/db/migrate.js';

const PG_BIN = 'C:\\Program Files\\PostgreSQL\\18\\bin';

async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 5433;
      srv.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

export interface TestDbHandle {
  pool: Pool;
  stop: () => Promise<void>;
}

export async function startTestDatabase(): Promise<TestDbHandle> {
  if (process.env.TEST_DATABASE_URL) {
    const pool = new Pool({
      connectionString: process.env.TEST_DATABASE_URL,
      ssl: process.env.TEST_DATABASE_URL.includes('localhost') ? false : { rejectUnauthorized: false },
    });
    await runMigrations(pool);
    return {
      pool,
      stop: async () => {
        await pool.end();
      },
    };
  }

  const port = await getFreePort();
  const dataDir = path.resolve(process.cwd(), '..', '.pgdata-test', `run-${process.pid}-${port}`);
  fs.mkdirSync(dataDir, { recursive: true });

  const initdb = path.join(PG_BIN, 'initdb.exe');
  const pgCtl = path.join(PG_BIN, 'pg_ctl.exe');
  const logFile = path.join(dataDir, 'postgres.log');

  execFileSync(initdb, ['-D', dataDir, '-U', 'postgres', '-A', 'trust', '--encoding=UTF8'], {
    stdio: 'pipe',
  });

  execFileSync(
    pgCtl,
    ['-D', dataDir, '-l', logFile, '-o', `-p ${port} -h 127.0.0.1`, '-w', 'start'],
    { stdio: 'ignore' }
  );

  const adminPool = new Pool({
    connectionString: `postgres://postgres@127.0.0.1:${port}/postgres`,
    ssl: false,
  });
  await adminPool.query('CREATE DATABASE harbor_test');
  await adminPool.end();

  const pool = new Pool({
    connectionString: `postgres://postgres@127.0.0.1:${port}/harbor_test`,
    ssl: false,
  });
  await runMigrations(pool);

  return {
    pool,
    stop: async () => {
      await pool.end();
      try {
        execFileSync(pgCtl, ['-D', dataDir, '-m', 'immediate', '-w', 'stop'], { stdio: 'pipe' });
      } catch {
        // Ignore stop errors during cleanup
      }
      fs.rmSync(dataDir, { recursive: true, force: true });
    },
  };
}
