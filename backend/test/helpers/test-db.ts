import { randomBytes } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';

const ADMIN_URL = process.env.TEST_DATABASE_ADMIN_URL ?? 'postgresql://clinic_platform:dev_platform_pw@127.0.0.1:5432/postgres';
const MIGRATIONS_DIR = join(process.cwd(), 'prisma', 'platform', 'migrations');

export interface TestDb { url: string; name: string; drop(): Promise<void> }

/** Creates a throwaway database and applies every platform migration file, in order, with plain SQL. */
export async function createTestDb(): Promise<TestDb> {
  const name = `clinic_platform_test_${randomBytes(4).toString('hex')}`;
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`CREATE DATABASE "${name}"`);
  await admin.end();

  const url = new URL(ADMIN_URL);
  url.pathname = `/${name}`;
  const c = new pg.Client({ connectionString: url.toString() });
  await c.connect();
  for (const dir of readdirSync(MIGRATIONS_DIR, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort()) {
    await c.query(readFileSync(join(MIGRATIONS_DIR, dir, 'migration.sql'), 'utf8'));
  }
  await c.end();

  return {
    url: url.toString(),
    name,
    async drop() {
      const a = new pg.Client({ connectionString: ADMIN_URL });
      await a.connect();
      await a.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
      await a.end();
    },
  };
}

export async function withClient<T>(url: string, fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try { return await fn(c); } finally { await c.end(); }
}
