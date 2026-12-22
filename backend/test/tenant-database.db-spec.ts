import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { PrismaClient } from '../src/generated/tenant/client.js';
import { TenantDatabaseAdminService } from '../src/tenant-database/tenant-database-admin.service.js';
import { TenantMigrationError, TenantMigrator } from '../src/tenant-database/tenant-migrator.js';
import { ADMIN_DB_URL } from './helpers/test-db.js';
import { generatedSectionDiffers, schemaParityProblems, type RuntimeDataModel } from './helpers/schema-parity.js';
import { addBranch, addUser, admin, provisionTenantDb, tx, withPg, type ProvisionedTenantDb } from './helpers/tenant-env.js';

const MIG_DIR = 'prisma/tenant/migrations';
const INIT = '20261221120000_b1_identity_org_settings';
const rejects = (p: Promise<unknown>, re: RegExp) => assert.rejects(p, re);

describe('tenant database: independent databases, roles and isolation', () => {
  let A: ProvisionedTenantDb;
  let B: ProvisionedTenantDb;
  before(async () => { A = await provisionTenantDb(); B = await provisionTenantDb(); });
  after(async () => { await A.drop(); await B.drop(); });

  it('creates two physically separate databases with distinct names, owners and credentials', async () => {
    assert.notEqual(A.creds.databaseName, B.creds.databaseName);
    assert.notEqual(A.creds.appPassword, B.creds.appPassword);
    assert.ok(await admin.exists(A.creds.databaseName));
    assert.ok(await admin.exists(B.creds.databaseName));
    for (const t of [A, B]) {
      const r = await withPg(t.ownerUrl, async (c) => ({
        db: (await c.query('select current_database() d')).rows[0].d,
        tables: (await c.query("select count(*)::int n from information_schema.tables where table_schema='public'")).rows[0].n,
        applied: (await c.query('select name from tenant_meta.migrations')).rows.map((x) => x.name),
      }));
      assert.equal(r.db, t.creds.databaseName);
      assert.equal(r.tables, 13);
      assert.deepEqual(r.applied, [INIT]);
    }
  });

  it('parity: tenant database vs tenant schema.prisma (NOT prisma migrate diff — Not Verified)', async () => {
    const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: A.appUrl, max: 1 }) });
    try {
      const problems = await schemaParityProblems({
        schemaPath: 'prisma/tenant/schema.prisma',
        runtimeModel: (prisma as unknown as { _runtimeDataModel: RuntimeDataModel })._runtimeDataModel,
        url: A.ownerUrl,
        allowedExtraIndexes: ['document_counters_key_global_key'],
      });
      assert.deepEqual(problems, []);
    } finally { await prisma.$disconnect(); }
    assert.equal(generatedSectionDiffers('prisma/tenant/schema.prisma', readFileSync(join(MIG_DIR, INIT, 'migration.sql'), 'utf8')), false);
  });

  it('data written in tenant A never appears in tenant B (through the application role and Prisma)', async () => {
    const pa = new PrismaClient({ adapter: new PrismaPg({ connectionString: A.appUrl, max: 2 }) });
    const pb = new PrismaClient({ adapter: new PrismaPg({ connectionString: B.appUrl, max: 2 }) });
    try {
      const branchA = await pa.branch.create({ data: { code: 'MAIN', codeNorm: 'main', name: 'Main A', nameNorm: 'main a' } });
      await pa.user.create({ data: { username: 'admin', usernameNorm: 'admin', displayName: 'Admin A', passwordHash: 'x', mainBranchId: branchA.id, allBranches: true } });
      await pa.setting.create({ data: { key: 'org.name', value: { ar: 'مؤسسة أ' } } });
      await pa.auditLog.create({ data: { action: 'test.write', detail: { tenant: 'A' } } });
      await pa.$queryRaw`SELECT next_document_number('visit.code', NULL)`;

      for (const m of ['branch', 'user', 'setting', 'auditLog', 'documentCounter', 'role', 'permission', 'session'] as const) {
        assert.equal(await (pb[m] as unknown as { count(): Promise<number> }).count(), 0, `tenant B has ${m} rows from tenant A`);
      }
      // B is fully usable with the SAME natural keys: uniqueness is per tenant database.
      const branchB = await pb.branch.create({ data: { code: 'MAIN', codeNorm: 'main', name: 'Main B', nameNorm: 'main b' } });
      await pb.user.create({ data: { username: 'admin', usernameNorm: 'admin', displayName: 'Admin B', passwordHash: 'y', mainBranchId: branchB.id, allBranches: true } });
      const counterB = await pb.$queryRaw<{ n: bigint }[]>`SELECT next_document_number('visit.code', NULL) AS n`;
      assert.equal(counterB[0]!.n, 1n); // B's counter is independent of A's
      assert.equal((await pa.user.findFirstOrThrow()).displayName, 'Admin A');
      assert.equal(await pa.branch.count(), 1);
    } finally { await pa.$disconnect(); await pb.$disconnect(); }
  });

  it('roles of tenant A cannot connect to tenant B, and vice versa', async () => {
    for (const [from, to] of [[A, B], [B, A]] as const) {
      for (const url of [from.appUrl, from.ownerUrl]) {
        const u = new URL(url); u.pathname = `/${to.creds.databaseName}`;
        await rejects(withPg(u.toString(), async () => undefined), /permission denied for database|no pg_hba|not allowed/i);
      }
    }
  });

  it('a tenant role cannot read the central platform database tables (connect may be allowed by default; data access is not)', async () => {
    const u = new URL(A.appUrl); u.pathname = '/clinic_platform';
    let outcome = '';
    try {
      await withPg(u.toString(), async (c) => { await rejects(c.query('select * from tenants'), /permission denied|does not exist/); });
      outcome = 'connected-but-denied';
    } catch (e) {
      assert.match(String(e), /permission denied for database/i);
      outcome = 'connect-denied';
    }
    assert.ok(['connected-but-denied', 'connect-denied'].includes(outcome));
  });

  it('the application role gets DML only: no DDL, no trigger changes, no TRUNCATE, no access to migration bookkeeping', async () => {
    await withPg(A.appUrl, async (c) => {
      await c.query("INSERT INTO settings (key, value, updated_at) VALUES ('ui.theme', '\"dark\"', now())");
      await rejects(c.query('DROP TABLE users CASCADE'), /must be owner/i);
      await rejects(c.query('ALTER TABLE users ADD COLUMN x int'), /must be owner/i);
      await rejects(c.query('ALTER TABLE audit_logs DISABLE TRIGGER audit_logs_append_only'), /must be owner/i);
      await rejects(c.query('DROP TRIGGER audit_logs_append_only ON audit_logs'), /must be owner/i);
      await rejects(c.query('TRUNCATE audit_logs'), /permission denied/i);
      await rejects(c.query('CREATE TABLE evil (id int)'), /permission denied for schema public/i);
      await rejects(c.query('SELECT * FROM tenant_meta.migrations'), /permission denied for schema tenant_meta/i);
      await rejects(c.query('CREATE ROLE sneaky'), /permission denied/i);
    });
  });

  it('the administrator role is not a superuser and the owner role cannot create roles or databases', async () => {
    const r = await withPg(ADMIN_DB_URL, (c) => c.query('select rolsuper from pg_roles where rolname = current_user'));
    assert.equal(r.rows[0].rolsuper, false);
    await withPg(A.ownerUrl, async (c) => {
      await rejects(c.query('CREATE ROLE x'), /permission denied/i);
      await rejects(c.query('CREATE DATABASE x'), /permission denied/i);
    });
  });
});

describe('tenant migrations: ordered, re-runnable, safe', () => {
  const migrator = new TenantMigrator();
  let t: ProvisionedTenantDb;
  before(async () => { t = await provisionTenantDb(false); });
  after(async () => { await t.drop(); });

  it('status before: everything pending; first run applies; second run applies nothing and keeps data', async () => {
    assert.deepEqual(await migrator.status(t.ownerUrl), { applied: [], pending: [INIT] });
    const first = await migrator.migrate(t.ownerUrl);
    assert.deepEqual(first, { applied: [INIT], alreadyApplied: [] });
    await withPg(t.appUrl, (c) => c.query("INSERT INTO settings (key, value, updated_at) VALUES ('keep.me', '1', now())"));
    const second = await migrator.migrate(t.ownerUrl);
    assert.deepEqual(second, { applied: [], alreadyApplied: [INIT] });
    const third = await migrator.migrate(t.ownerUrl);
    assert.deepEqual(third.applied, []);
    const r = await withPg(t.ownerUrl, async (c) => ({
      rows: (await c.query('select count(*)::int n from tenant_meta.migrations')).rows[0].n,
      kept: (await c.query("select count(*)::int n from settings where key = 'keep.me'")).rows[0].n,
      tables: (await c.query("select count(*)::int n from information_schema.tables where table_schema='public'")).rows[0].n,
    }));
    assert.deepEqual(r, { rows: 1, kept: 1, tables: 13 });
    assert.deepEqual(await migrator.status(t.ownerUrl), { applied: [INIT], pending: [] });
  });

  it('concurrent migrators on a fresh database apply each migration exactly once without errors', async () => {
    const fresh = await provisionTenantDb(false);
    try {
      const reports = await Promise.all([1, 2, 3, 4].map(() => migrator.migrate(fresh.ownerUrl)));
      assert.equal(reports.filter((r) => r.applied.length === 1).length, 1);
      assert.equal(reports.filter((r) => r.applied.length === 0).length, 3);
      const n = await withPg(fresh.ownerUrl, async (c) => (await c.query('select count(*)::int n from tenant_meta.migrations')).rows[0].n);
      assert.equal(n, 1);
    } finally { await fresh.drop(); }
  });

  describe('with custom migration folders', () => {
    let dir: string;
    const write = (name: string, sql: string) => { mkdirSync(join(dir, name), { recursive: true }); writeFileSync(join(dir, name, 'migration.sql'), sql); };
    const tables = (url: string) => withPg(url, async (c) => (await c.query("select table_name from information_schema.tables where table_schema='public' order by 1")).rows.map((r) => r.table_name as string));
    let db: ProvisionedTenantDb;
    before(() => { dir = mkdtempSync(join(tmpdir(), 'tenant-mig-')); });
    after(() => { rmSync(dir, { recursive: true, force: true }); });

    it('a failing migration is rolled back completely, earlier ones stay, and the fixed file then applies', async () => {
      db = await provisionTenantDb(false);
      try {
        write('20300101000000_one', 'CREATE TABLE t_one (id int primary key);');
        write('20300101000100_two', 'CREATE TABLE t_two (id int primary key);\nINSERT INTO t_two VALUES (1);\nTHIS IS NOT SQL;');
        const m = new TenantMigrator(dir);
        await assert.rejects(m.migrate(db.ownerUrl), (e: unknown) => e instanceof TenantMigrationError && e.code === 'MIGRATION_FAILED' && e.migration === '20300101000100_two');
        assert.deepEqual(await tables(db.ownerUrl), ['t_one']); // t_two (and its row) rolled back
        assert.deepEqual((await m.status(db.ownerUrl)), { applied: ['20300101000000_one'], pending: ['20300101000100_two'] });
        write('20300101000100_two', 'CREATE TABLE t_two (id int primary key);');
        assert.deepEqual((await m.migrate(db.ownerUrl)).applied, ['20300101000100_two']);
        assert.deepEqual(await tables(db.ownerUrl), ['t_one', 't_two']);
      } finally { await db.drop(); }
    });

    it('refuses edited, unknown, out-of-order and badly named migrations and changes nothing', async () => {
      db = await provisionTenantDb(false);
      try {
        rmSync(dir, { recursive: true, force: true }); mkdirSync(dir);
        write('20310101000000_a', 'CREATE TABLE t_a (id int);');
        const m = new TenantMigrator(dir);
        await m.migrate(db.ownerUrl);

        write('20310101000000_a', 'CREATE TABLE t_a (id int);\n-- edited');
        await assert.rejects(m.migrate(db.ownerUrl), (e: unknown) => (e as TenantMigrationError).code === 'CHECKSUM_MISMATCH');
        write('20310101000000_a', 'CREATE TABLE t_a (id int);');

        write('20300101000000_older', 'CREATE TABLE t_older (id int);');
        await assert.rejects(m.migrate(db.ownerUrl), (e: unknown) => (e as TenantMigrationError).code === 'OUT_OF_ORDER');
        assert.deepEqual(await tables(db.ownerUrl), ['t_a']);
        rmSync(join(dir, '20300101000000_older'), { recursive: true });

        const emptyDir = mkdtempSync(join(tmpdir(), 'tenant-mig-empty-'));
        await assert.rejects(new TenantMigrator(emptyDir).migrate(db.ownerUrl), (e: unknown) => (e as TenantMigrationError).code === 'UNKNOWN_APPLIED');
        rmSync(emptyDir, { recursive: true });

        write('bad-name', 'SELECT 1;');
        assert.throws(() => m.listLocal(), (e: unknown) => (e as TenantMigrationError).code === 'INVALID_NAME');
        assert.deepEqual(await tables(db.ownerUrl), ['t_a']);
      } finally { await db.drop(); }
    });
  });

  it('migration errors never contain the connection password', async () => {
    const bad = new URL(t.ownerUrl); bad.password = 'definitely-wrong-pw';
    await assert.rejects(migrator.migrate(bad.toString()), (e: unknown) => !String((e as Error).message).includes('definitely-wrong-pw') && !String((e as Error).message).includes(t.creds.ownerPassword));
  });
});

describe('tenant database administration', () => {
  it('rejects unsafe identifiers, refuses to overwrite an existing tenant, cleans up after itself and drops idempotently', async () => {
    await assert.rejects(admin.create({ databaseName: 'x"; DROP DATABASE clinic_platform;--', ownerRole: 'a_owner', appRole: 'a_app' }), /Invalid tenant database identifier/);
    await assert.rejects(admin.create({ databaseName: 'clinic_t_same', ownerRole: 'clinic_t_same', appRole: 'clinic_t_same_app' }), /distinct/);

    const t = await provisionTenantDb(false);
    try {
      await assert.rejects(admin.create({ databaseName: t.creds.databaseName, ownerRole: t.creds.ownerRole, appRole: t.creds.appRole }), /creation failed/);
      assert.ok(await admin.exists(t.creds.databaseName), 'existing tenant must survive a failed duplicate create');
      await withPg(t.ownerUrl, (c) => c.query('select 1')); // and its credentials still work
      const failedNames = { databaseName: 'clinic_t_aaaaaaaaaaaa', ownerRole: `${t.creds.ownerRole}`, appRole: 'clinic_t_aaaaaaaaaaaa_app' };
      await assert.rejects(admin.create(failedNames), /creation failed/); // owner role already exists
      const leftovers = await withPg(ADMIN_DB_URL, async (c) => ({
        db: (await c.query("select 1 from pg_database where datname = 'clinic_t_aaaaaaaaaaaa'")).rowCount,
        app: (await c.query("select 1 from pg_roles where rolname = 'clinic_t_aaaaaaaaaaaa_app'")).rowCount,
      }));
      assert.deepEqual(leftovers, { db: 0, app: 0 });
    } finally { await t.drop(); }
    await admin.drop(t.creds); // second drop is a no-op
    assert.equal(await admin.exists(t.creds.databaseName), false);
    const roles = await withPg(ADMIN_DB_URL, (c) => c.query('select rolname from pg_roles where rolname = any($1)', [[t.creds.ownerRole, t.creds.appRole]]));
    assert.equal(roles.rowCount, 0);
  });

  it('errors do not leak the administrator password', async () => {
    const u = new URL(ADMIN_DB_URL); u.password = 'wrong-admin-password';
    await assert.rejects(new TenantDatabaseAdminService(u.toString()).create(), (e: unknown) => !String((e as Error).message).includes('wrong-admin-password'));
  });

  it('is unavailable (503) when no administrator URL is configured', async () => {
    await assert.rejects(new TenantDatabaseAdminService(undefined).create(), /not configured/);
  });
});
