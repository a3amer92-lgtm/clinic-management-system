import pg from 'pg';
import { TenantDatabaseAdminService, type TenantDbCredentials } from '../../src/tenant-database/tenant-database-admin.service.js';
import { TenantMigrator } from '../../src/tenant-database/tenant-migrator.js';
import { ADMIN_DB_URL } from './test-db.js';

export const admin = new TenantDatabaseAdminService(ADMIN_DB_URL);

export interface ProvisionedTenantDb { creds: TenantDbCredentials; ownerUrl: string; appUrl: string; drop(): Promise<void> }

/** Creates a real tenant database + roles and applies every tenant migration to it. */
export async function provisionTenantDb(migrate = true): Promise<ProvisionedTenantDb> {
  const creds = await admin.create();
  const ownerUrl = admin.connectionString(creds, 'owner');
  const appUrl = admin.connectionString(creds, 'app');
  if (migrate) await new TenantMigrator().migrate(ownerUrl);
  return { creds, ownerUrl, appUrl, drop: () => admin.drop(creds) };
}

export async function withPg<T>(url: string, fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try { return await fn(c); } finally { await c.end(); }
}

/** Runs fn inside BEGIN/COMMIT. Deferred constraint triggers fire at COMMIT, so a violation rejects the returned promise. */
export async function tx<T>(c: pg.Client, fn: () => Promise<T>): Promise<T> {
  await c.query('BEGIN');
  try {
    const r = await fn();
    await c.query('COMMIT');
    return r;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => undefined);
    throw e;
  }
}

export async function addBranch(c: pg.Client, code: string, name = `Branch ${code}`): Promise<string> {
  const r = await c.query('INSERT INTO branches (id, code, code_norm, name, name_norm, updated_at) VALUES (gen_random_uuid(), $1, $2, $3, $4, now()) RETURNING id', [code, code.toLowerCase(), name, name.toLowerCase()]);
  return r.rows[0].id as string;
}

export async function addUser(c: pg.Client, username: string, mainBranch: string, o: { allBranches?: boolean; access?: string[]; maxDiscount?: number } = {}): Promise<string> {
  const r = await c.query(
    `INSERT INTO users (id, username, username_norm, display_name, password_hash, main_branch_id, all_branches, max_discount, updated_at)
     VALUES (gen_random_uuid(), $1, $5, $1, 'hash', $2, $3, $4, now()) RETURNING id`,
    [username, mainBranch, o.allBranches ?? false, o.maxDiscount ?? 0, username.toLowerCase()],
  );
  const id = r.rows[0].id as string;
  for (const b of o.access ?? [mainBranch]) if (!o.allBranches || o.access) await c.query('INSERT INTO user_branch_access (user_id, branch_id) VALUES ($1, $2)', [id, b]);
  return id;
}
