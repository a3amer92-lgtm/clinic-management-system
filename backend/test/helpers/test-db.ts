import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';

const ADMIN_URL = process.env.TEST_DATABASE_ADMIN_URL ?? 'postgresql://clinic_platform:dev_platform_pw@127.0.0.1:5432/postgres';
const MIGRATIONS_DIR = join(process.cwd(), 'prisma', 'platform', 'migrations');

export const ADMIN_DB_URL = ADMIN_URL;

export interface TestDb { url: string; name: string; drop(): Promise<void> }

/** Creates an empty throwaway database (no migrations applied). */
export async function createEmptyDb(prefix = 'clinic_empty'): Promise<TestDb> {
  const name = `${prefix}_${randomBytes(4).toString('hex')}`;
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`CREATE DATABASE "${name}"`);
  await admin.end();
  const url = new URL(ADMIN_URL);
  url.pathname = `/${name}`;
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

/**
 * Production role layout: a database owned by a migration role, migrated by it, with runtime privileges applied by
 * the real tool; `url` is the unprivileged API role.
 */
export async function createSplitRoleDb(): Promise<TestDb & { migratorUrl: string; apiRole: string }> {
  const suffix = randomBytes(4).toString('hex');
  const [name, migrator, api] = [`clinic_platform_split_${suffix}`, `test_migrator_${suffix}`, `test_api_${suffix}`];
  await withClient(ADMIN_URL, async (a) => {
    for (const role of [migrator, api]) await a.query(`CREATE ROLE ${role} LOGIN PASSWORD 'test-pw'`);
    await a.query(`GRANT ${migrator} TO CURRENT_USER WITH INHERIT TRUE, SET TRUE`);
    await a.query(`CREATE DATABASE ${name} OWNER ${migrator}`);
  });
  const as = (role: string) => {
    const url = new URL(ADMIN_URL);
    Object.assign(url, { username: role, password: 'test-pw', pathname: `/${name}` });
    return url.toString();
  };
  await withClient(as(migrator), async (c) => {
    await c.query(`REVOKE CONNECT ON DATABASE ${name} FROM PUBLIC`);
    for (const dir of readdirSync(MIGRATIONS_DIR, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort()) {
      await c.query(readFileSync(join(MIGRATIONS_DIR, dir, 'migration.sql'), 'utf8'));
    }
  });
  execFileSync(process.execPath, ['tools/apply-runtime-grants.mjs'], { env: { ...process.env, DATABASE_URL_PLATFORM_MIGRATE: as(migrator), PLATFORM_RUNTIME_ROLE: api }, stdio: 'pipe' });
  return {
    url: as(api), migratorUrl: as(migrator), apiRole: api, name,
    drop: () => withClient(ADMIN_URL, async (a) => {
      await a.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      for (const role of [api, migrator]) await a.query(`DROP ROLE IF EXISTS ${role}`);
    }),
  };
}
