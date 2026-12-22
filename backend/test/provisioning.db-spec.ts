import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { PasswordService } from '../src/platform/auth/password.service.js';
import { NEXT_STEP, type ProvisioningStep } from '../src/provisioning/provisioning-states.js';
import { TENANT_PERMISSIONS } from '../src/tenant-database/tenant-defaults.js';
import { ADMIN_PASSWORD, bootProvisioning, type ProvisioningEnv } from './helpers/provisioning-env.js';
import { ADMIN_DB_URL, createEmptyDb, withClient } from './helpers/test-db.js';
import { readFileSync } from 'node:fs';

const STEPS = Object.values(NEXT_STEP) as ProvisioningStep[];
const failOnce = (point: string, step: ProvisioningStep) => {
  let done = false;
  return { at: (p: string, s: ProvisioningStep) => { if (!done && p === point && s === step) { done = true; throw new Error('injected failure'); } } };
};

describe('tenant provisioning (real PostgreSQL)', () => {
  let env: ProvisioningEnv;
  const output: string[] = [];
  const originals = { out: process.stdout.write.bind(process.stdout), err: process.stderr.write.bind(process.stderr) };

  before(async () => { env = await bootProvisioning(); });
  after(async () => { await env.close(); });

  const tenantDatabases = async (tenantId: string) => {
    const c = await env.credentials(tenantId);
    return withClient(ADMIN_DB_URL, async (a) => ({
      databases: (await a.query('SELECT count(*)::int n FROM pg_database WHERE datname = $1', [c.databaseName])).rows[0].n,
      roles: (await a.query('SELECT count(*)::int n FROM pg_roles WHERE rolname = ANY($1)', [[c.ownerRole, c.appRole]])).rows[0].n,
    }));
  };
  const appQuery = async (tenantId: string, sql: string) => {
    const c = await env.credentials(tenantId);
    return withClient(env.admin.connectionString(c, 'app'), async (db) => (await db.query(sql)).rows);
  };
  const platformSql = (sql: string) => withClient(env.db.url, (c) => c.query(sql));
  /** Installs a trigger that makes one real write fail; returns the remover. */
  const sabotage = async (url: string, table: string, event: string, when = '') => {
    await withClient(url, async (c) => {
      await c.query(`CREATE OR REPLACE FUNCTION test_boom() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'sabotaged'; END $$`);
      await c.query(`CREATE TRIGGER test_boom BEFORE ${event} ON ${table} FOR EACH ROW ${when} EXECUTE FUNCTION test_boom()`);
    });
    return () => withClient(url, async (c) => { await c.query(`DROP TRIGGER test_boom ON ${table}`); });
  };

  it('registration returns a safe response and the tenant is NOT active', async () => {
    const { response, jobId } = await env.register();
    assert.equal(response.status, 'provisioning');
    assert.equal(response.provisioning.state, 'pending');
    assert.doesNotMatch(JSON.stringify(response), /password|argon2|postgresql:|clinic_t_/i);
    const job = await env.job(jobId);
    assert.ok(!JSON.stringify(job.payload).includes(ADMIN_PASSWORD));
  });

  it('provisions an independent database with defaults and an administrator, then activates', async () => {
    const { tenantId, jobId } = await env.register();
    process.stdout.write = ((s: string | Uint8Array, ...a: unknown[]) => { output.push(String(s)); return (originals.out as (...x: unknown[]) => boolean)(s, ...a); }) as typeof process.stdout.write;
    process.stderr.write = ((s: string | Uint8Array, ...a: unknown[]) => { output.push(String(s)); return (originals.err as (...x: unknown[]) => boolean)(s, ...a); }) as typeof process.stderr.write;
    try {
      assert.equal(await env.runner().run(jobId), 'activated');
    } finally {
      process.stdout.write = originals.out;
      process.stderr.write = originals.err;
    }

    const job = await env.job(jobId);
    assert.equal(job.tenant.status, 'active');
    assert.ok(job.tenant.provisionedAt);
    assert.equal(job.tenant.schemaVersion, '20261221120000_b1_identity_org_settings');
    assert.ok(!('passwordHash' in (job.payload as { admin: object }).admin), 'hash removed after activation');
    const events = await env.prisma.client.tenantProvisioningEvent.findMany({ where: { jobId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
    assert.deepEqual(events.map((e) => e.toState), ['pending', ...STEPS]);

    assert.deepEqual(await tenantDatabases(tenantId), { databases: 1, roles: 2 });
    const c = await env.credentials(tenantId);
    await withClient(ADMIN_DB_URL, async (a) => {
      assert.equal((await a.query('SELECT pg_get_userbyid(datdba) o FROM pg_database WHERE datname = $1', [c.databaseName])).rows[0].o, c.ownerRole);
      const roles = (await a.query('SELECT rolsuper, rolcreatedb, rolcreaterole, rolreplication FROM pg_roles WHERE rolname = ANY($1)', [[c.ownerRole, c.appRole]])).rows;
      for (const r of roles) assert.deepEqual(Object.values(r), [false, false, false, false]);
    });
    await assert.rejects(() => appQuery(tenantId, 'CREATE TABLE x (i int)'), /permission denied/);
    await assert.rejects(() => appQuery(tenantId, 'SELECT * FROM tenant_meta.migrations'), /permission denied/);

    const [counts] = await appQuery(tenantId, `SELECT (SELECT count(*)::int FROM permissions) p, (SELECT count(*)::int FROM roles WHERE is_system) r,
      (SELECT count(*)::int FROM role_permissions) rp, (SELECT count(*)::int FROM branches) b, (SELECT count(*)::int FROM users) u,
      (SELECT count(*)::int FROM settings WHERE key = 'organization.profile') s`);
    assert.deepEqual(counts, { p: TENANT_PERMISSIONS.length, r: 1, rp: TENANT_PERMISSIONS.length, b: 1, u: 1, s: 1 });
    const [user] = await appQuery(tenantId, 'SELECT username_norm, password_hash, all_branches, must_change_password FROM users');
    assert.equal(user!.username_norm, 'admin.user');
    assert.equal(user!.all_branches, true);
    assert.equal(user!.must_change_password, true);
    assert.ok(await new PasswordService().verify(user!.password_hash as string, ADMIN_PASSWORD));

    assert.equal(await env.runner().run(jobId), 'noop');
  });

  it('stores credentials encrypted; no plaintext secret in any platform table or in process output', async () => {
    const connections = await env.prisma.client.tenantDatabaseConnection.findMany();
    assert.ok(connections.length >= 1);
    const secrets = [ADMIN_PASSWORD, env.key];
    for (const row of connections) {
      const c = await env.credentials(row.tenantId);
      assert.match(row.passwordEnc, /^v1\./);
      assert.match(row.ownerPasswordEnc!, /^v1\./);
      secrets.push(c.appPassword, c.ownerPassword);
    }
    const tables = (await platformSql(`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`)).rows.map((r) => r.tablename as string);
    let dump = '';
    for (const t of tables) dump += JSON.stringify((await platformSql(`SELECT * FROM "${t}"`)).rows);
    for (const s of secrets) {
      assert.ok(!dump.includes(s), 'secret found in the platform database');
      assert.ok(!output.join('').includes(s), 'secret found in process output');
    }
  });

  it('keeps tenants isolated: one tenant’s role cannot connect to another tenant’s database', async () => {
    const a = await env.register();
    const b = await env.register();
    assert.equal(await env.runner().run(a.jobId), 'activated');
    assert.equal(await env.runner().run(b.jobId), 'activated');
    const [ca, cb] = [await env.credentials(a.tenantId), await env.credentials(b.tenantId)];
    assert.notEqual(ca.databaseName, cb.databaseName);
    await assert.rejects(() => withClient(env.admin.connectionString({ ...ca, databaseName: cb.databaseName }, 'app'), async () => undefined), /permission denied for database/);
  });

  describe('a failure before or after any step is recorded, leaves the tenant inactive, and a re-run completes without duplicates', () => {
    const cases: [string, ProvisioningStep][] = [['credentials_stored', 'db_created'], ...STEPS.flatMap((s) => [['before', s], ['after', s]] as [string, ProvisioningStep][])];
    for (const [point, step] of cases) {
      it(`${point} ${step}`, async () => {
        const { tenantId, jobId } = await env.register();
        assert.equal(await env.runner({ hooks: failOnce(point, step) }).run(jobId), 'retry');
        const failed = await env.job(jobId);
        assert.equal(failed.failedStep, step);
        assert.equal(failed.lastError, `${step}: UNEXPECTED`);
        assert.equal(NEXT_STEP[failed.state], step, 'resume point is the last committed step');
        assert.equal(failed.tenant.status, 'provisioning');
        assert.equal(failed.tenant.provisionedAt, null);

        assert.equal(await env.runner().run(jobId), 'activated');
        assert.deepEqual(await tenantDatabases(tenantId), { databases: 1, roles: 2 });
        const [n] = await appQuery(tenantId, 'SELECT (SELECT count(*)::int FROM users) u, (SELECT count(*)::int FROM branches) b, (SELECT count(*)::int FROM roles) r');
        assert.deepEqual(n, { u: 1, b: 1, r: 1 });
      });
    }
  });

  describe('real infrastructure failures', () => {
    it('refuses to provision with a superuser as TENANT_DB_ADMIN_URL', { skip: !process.env.TEST_SUPERUSER_URL && 'TEST_SUPERUSER_URL not set' }, async () => {
      const role = `test_su_${randomBytes(4).toString('hex')}`;
      // Needs a superuser to make one; skipped (and reported as skipped) otherwise.
      const su = process.env.TEST_SUPERUSER_URL!;
      await withClient(su, (c) => c.query(`CREATE ROLE ${role} LOGIN SUPERUSER PASSWORD 'pw'`));
      try {
        const { tenantId, jobId } = await env.register();
        const url = new URL(su); url.username = role; url.password = 'pw';
        assert.equal(await env.runner({ adminUrl: url.toString() }).run(jobId), 'retry');
        assert.equal((await env.job(jobId)).lastError, 'db_created: ADMIN_IS_SUPERUSER');
        assert.equal(await env.admin.exists((await env.credentials(tenantId)).databaseName), false);
      } finally {
        await withClient(su, (c) => c.query(`DROP ROLE ${role}`));
      }
    });

    it('resumes a half-finished database creation (owner role exists, nothing else)', async () => {
      const { tenantId, jobId } = await env.register();
      const hooks = { at: async (p: string) => {
        if (p !== 'credentials_stored') return;
        const c = await env.credentials(tenantId);
        await withClient(ADMIN_DB_URL, (a) => a.query(`CREATE ROLE ${c.ownerRole} LOGIN`));
        throw new Error('crash');
      } };
      assert.equal(await env.runner({ hooks }).run(jobId), 'retry');
      assert.equal(await env.runner().run(jobId), 'activated');
      assert.deepEqual(await tenantDatabases(tenantId), { databases: 1, roles: 2 });
    });

    const expectRetryThenSuccess = async (jobId: string, run: Promise<string>, step: ProvisioningStep, code: RegExp, repair: () => Promise<unknown> = async () => undefined) => {
      assert.equal(await run, 'retry');
      const j = await env.job(jobId);
      assert.equal(j.failedStep, step);
      assert.match(j.lastError!, code);
      assert.doesNotMatch(j.lastError!, /sabotaged|postgresql:|127\.0\.0\.1/);
      assert.equal(j.tenant.status, 'provisioning');
      await repair();
      assert.equal(await env.runner().run(jobId), 'activated');
    };

    it('database creation: provisioning server unreachable', async () => {
      const { jobId } = await env.register();
      await expectRetryThenSuccess(jobId, env.runner({ adminUrl: 'postgresql://nobody:x@127.0.0.1:1/postgres' }).run(jobId), 'db_created', /ECONNREFUSED/);
    });

    it('credential encryption: invalid key creates nothing', async () => {
      const { tenantId, jobId } = await env.register();
      const run = env.runner({ encryptionKey: 'not-a-key' }).run(jobId);
      assert.equal(await run, 'retry');
      assert.equal((await env.job(jobId)).lastError, 'db_created: KEY_INVALID');
      assert.equal(await env.prisma.client.tenantDatabaseConnection.count({ where: { tenantId } }), 0);
      assert.equal(await env.runner().run(jobId), 'activated');
    });

    it('credential storage: the platform database rejects the row, so no database is created', async () => {
      const { jobId } = await env.register();
      const before = (await withClient(ADMIN_DB_URL, (c) => c.query(`SELECT count(*)::int n FROM pg_database WHERE datname LIKE 'clinic\\_t\\_%'`))).rows[0].n;
      const repair = await sabotage(env.db.url, 'tenant_database_connections', 'INSERT');
      assert.equal(await env.runner().run(jobId), 'retry');
      assert.equal((await env.job(jobId)).failedStep, 'db_created');
      assert.equal((await withClient(ADMIN_DB_URL, (c) => c.query(`SELECT count(*)::int n FROM pg_database WHERE datname LIKE 'clinic\\_t\\_%'`))).rows[0].n, before);
      await repair();
      assert.equal(await env.runner().run(jobId), 'activated');
    });

    it('migration: a broken migration rolls back and the same database is reused', async () => {
      const { tenantId, jobId } = await env.register();
      const dir = mkdtempSync(join(tmpdir(), 'mig-'));
      cpSync('prisma/tenant/migrations', dir, { recursive: true });
      mkdirSync(join(dir, '29990101000000_broken'));
      writeFileSync(join(dir, '29990101000000_broken', 'migration.sql'), 'CREATE TABLE half (i int); SELECT nonsense;');
      try {
        let databaseName = '';
        const run = env.runner({ migrationsDir: dir }).run(jobId);
        await expectRetryThenSuccess(jobId, run, 'migrated', /PG_42703/, async () => { databaseName = (await env.credentials(tenantId)).databaseName; });
        assert.equal((await env.credentials(tenantId)).databaseName, databaseName);
      } finally { rmSync(dir, { recursive: true, force: true }); }
    });

    it('migration: the statement timeout bounds a hanging migration', async () => {
      const { jobId } = await env.register();
      const dir = mkdtempSync(join(tmpdir(), 'mig-'));
      cpSync('prisma/tenant/migrations', dir, { recursive: true });
      mkdirSync(join(dir, '29990101000000_slow'));
      writeFileSync(join(dir, '29990101000000_slow', 'migration.sql'), 'SELECT pg_sleep(30);');
      try {
        await expectRetryThenSuccess(jobId, env.runner({ migrationsDir: dir, settings: { statementTimeoutMs: 1500 } }).run(jobId), 'migrated', /PG_57014|TIMEOUT/);
      } finally { rmSync(dir, { recursive: true, force: true }); }
    });

    for (const [name, table, step] of [['seeding', 'permissions', 'seeded'], ['branch initialisation', 'branches', 'seeded'], ['administrator creation', 'users', 'admin_created']] as const) {
      it(`${name}: a rejected insert rolls the whole step back`, async () => {
        const { tenantId, jobId } = await env.register();
        let repair: () => Promise<void> = async () => undefined;
        const hooks = { at: async (p: string, s: ProvisioningStep) => {
          if (p === 'before' && s === step) repair = await sabotage(env.admin.connectionString(await env.credentials(tenantId), 'owner'), table, 'INSERT');
        } };
        const run = env.runner({ hooks }).run(jobId);
        await expectRetryThenSuccess(jobId, run, step, /: /, () => repair());
      });
    }

    it('final activation: if the tenant update fails, the job is not marked activated either (atomic)', async () => {
      const { jobId } = await env.register();
      const repair = await sabotage(env.db.url, 'tenants', 'UPDATE', `WHEN (NEW.status = 'active')`);
      assert.equal(await env.runner().run(jobId), 'retry');
      const j = await env.job(jobId);
      assert.deepEqual([j.state, j.failedStep, j.tenant.status], ['admin_created', 'activated', 'provisioning']);
      await repair();
      assert.equal(await env.runner().run(jobId), 'activated');
    });

    for (const table of ['tenants', 'tenant_provisioning_jobs']) {
      it(`registration: a failed insert into ${table} leaves no partial records`, async () => {
        const repair = await sabotage(env.db.url, table, 'INSERT');
        const body = env.body();
        const r = await env.http.post('/platform/tenants').set('Cookie', env.cookie).send(body).expect(500);
        assert.doesNotMatch(JSON.stringify(r.body), /sabotaged/);
        await repair();
        assert.equal(await env.prisma.client.tenant.count({ where: { slug: body.slug } }), 0);
        await env.register(body.slug);
      });
    }
  });

  describe('terminal failure, manual retry and cleanup', () => {
    const failTerminally = async (jobId: string, step: ProvisioningStep) => {
      const hooks = { at: (p: string, s: ProvisioningStep) => { if (p === 'before' && s === step) throw new Error('always'); } };
      const outcomes = [];
      for (let i = 0; i < 3; i++) outcomes.push(await env.runner({ hooks }).run(jobId));
      assert.deepEqual(outcomes, ['retry', 'retry', 'failed']);
    };
    const retry = (tenantId: string, cookie: string) => env.http.post(`/platform/tenants/${tenantId}/provisioning/retry`).set('Cookie', cookie);

    it('a failed tenant never becomes active, by any route', async () => {
      const { tenantId, jobId } = await env.register();
      await failTerminally(jobId, 'activated');
      const j = await env.job(jobId);
      assert.deepEqual([j.state, j.completedStep, j.tenant.status], ['failed', 'admin_created', 'provisioning']);
      assert.equal(await env.runner().run(jobId), 'noop');
      for (const status of ['active', 'suspended']) await env.http.patch(`/platform/tenants/${tenantId}/status`).set('Cookie', env.cookie).send({ status }).expect(409);
      await assert.rejects(() => platformSql(`UPDATE tenants SET status = 'active' WHERE id = '${tenantId}'`), /tenants_live_requires_provisioned_chk/);
    });

    it('retry needs write permission, is accepted once under concurrency, and resumes from the last step', async () => {
      const { tenantId, jobId } = await env.register();
      await failTerminally(jobId, 'seeded');
      await env.http.post(`/platform/tenants/${tenantId}/provisioning/retry`).expect(401);
      await retry(tenantId, env.readerCookie).expect(403);
      const codes = (await Promise.all([1, 2, 3].map(() => retry(tenantId, env.cookie)))).map((r) => r.status).sort();
      assert.deepEqual(codes, [202, 409, 409]);
      assert.equal((await env.job(jobId)).state, 'migrated');
      assert.equal(await env.runner().run(jobId), 'activated');
      await retry(tenantId, env.cookie).expect(409);

      const history = await env.http.get(`/platform/tenants/${tenantId}/provisioning`).set('Cookie', env.readerCookie).expect(200);
      const types = history.body.jobs[0].events.map((e: { type: string }) => e.type);
      for (const t of ['created', 'transition', 'attempt_failed', 'failed', 'manual_retry']) assert.ok(types.includes(t), t);
      assert.doesNotMatch(JSON.stringify(history.body), /payload|password|argon2|passwordEnc/i);
      await assert.rejects(() => platformSql(`DELETE FROM tenant_provisioning_events WHERE job_id = '${jobId}'`), /append-only/);
      const audit = (await env.prisma.client.platformAuditLog.findMany({ where: { tenantId } })).map((a) => a.action);
      for (const a of ['platform.tenant.create', 'platform.provisioning.request', 'platform.provisioning.failed', 'platform.provisioning.retry', 'platform.provisioning.activated']) assert.ok(audit.includes(a), a);
    });

    it('lists incomplete provisionings without credentials', async () => {
      const r = await env.http.get('/platform/provisioning-jobs?incomplete=true&pageSize=100').set('Cookie', env.readerCookie).expect(200);
      assert.ok(r.body.total >= 1);
      assert.ok(r.body.items.every((i: { state: string }) => i.state !== 'activated'));
      assert.doesNotMatch(JSON.stringify(r.body), /payload|password|argon2|postgresql:|dbUser|ownerUser/i);
      await env.http.get('/platform/provisioning-jobs?state=failed&incomplete=true').set('Cookie', env.cookie).expect(200);
      await env.http.get('/platform/provisioning-jobs?state=bogus').set('Cookie', env.cookie).expect(400);
      await env.http.get('/platform/provisioning-jobs').expect(401);
    });

    it('a crash loop that never records a result still ends in failed', async () => {
      const { jobId } = await env.register();
      await env.prisma.client.tenantProvisioningJob.update({ where: { id: jobId }, data: { attempt: 3 } });
      assert.equal(await env.runner().run(jobId), 'failed');
      assert.equal((await env.job(jobId)).lastError, 'db_created: ATTEMPTS_EXHAUSTED');
    });

    it('cleanup drops only a failed, never-activated database, and a retry then starts from nothing', async () => {
      const { tenantId, jobId } = await env.register();
      await assert.rejects(() => env.runner().cleanup(tenantId), { code: 'CLEANUP_REFUSED' });
      await failTerminally(jobId, 'activated');
      const c = await env.credentials(tenantId);
      await env.runner().cleanup(tenantId);
      assert.equal(await env.admin.exists(c.databaseName), false);
      assert.equal(await env.prisma.client.tenantDatabaseConnection.count({ where: { tenantId } }), 0);
      assert.equal((await env.job(jobId)).completedStep, 'pending');
      await retry(tenantId, env.cookie).expect(202);
      assert.equal(await env.runner().run(jobId), 'activated');
      await assert.rejects(() => env.runner().cleanup(tenantId), { code: 'CLEANUP_REFUSED' });
    });

    for (const when of ['before the reset is recorded', 'while the database is being dropped'] as const) {
      it(`a manual retry arriving ${when} never leaves an unresumable job`, async () => {
        const { tenantId, jobId } = await env.register();
        await failTerminally(jobId, 'activated');
        const { databaseName } = await env.credentials(tenantId);
        const runner = env.runner();
        const { admin } = runner as unknown as { admin: Record<'exists' | 'drop', (a: unknown) => Promise<unknown>> };
        const method = when === 'before the reset is recorded' ? 'exists' : 'drop';
        const original = admin[method].bind(admin);
        admin[method] = async (a) => { await retry(tenantId, env.cookie).expect(202); return original(a); };
        if (method === 'exists') {
          await assert.rejects(() => runner.cleanup(tenantId), { code: 'BUSY' });
          assert.equal(await env.admin.exists(databaseName), true, 'nothing was dropped');
        } else {
          await runner.cleanup(tenantId);
        }
        assert.equal(await env.runner().run(jobId), 'activated');
      });
    }

    it('a cleanup interrupted during the drop can simply be retried', async () => {
      const { tenantId, jobId } = await env.register();
      await failTerminally(jobId, 'activated');
      const runner = env.runner();
      const { admin } = runner as unknown as { admin: { drop: () => Promise<void> } };
      admin.drop = async () => { throw new Error('process died'); };
      await assert.rejects(() => runner.cleanup(tenantId), /process died/);
      assert.equal((await env.job(jobId)).completedStep, 'pending');
      await retry(tenantId, env.cookie).expect(202);
      assert.equal(await env.runner().run(jobId), 'activated');
    });

    it('cleanup is refused when the database holds more than the initial administrator', async () => {
      const { tenantId, jobId } = await env.register();
      await failTerminally(jobId, 'activated');
      const c = await env.credentials(tenantId);
      await withClient(env.admin.connectionString(c, 'app'), (db) => db.query(
        `INSERT INTO users (id, username, username_norm, display_name, password_hash, main_branch_id, all_branches, updated_at)
         SELECT gen_random_uuid(), 'second', 'second', 'Second', 'h', id, true, now() FROM branches`));
      await assert.rejects(() => env.runner().cleanup(tenantId), { code: 'CLEANUP_REFUSED' });
      assert.equal(await env.admin.exists(c.databaseName), true);
    });
  });

  describe('concurrency, duplicates and timeouts', () => {
    it('concurrent workers on one job: exactly one executes, one database exists', async () => {
      const { tenantId, jobId } = await env.register();
      const outcomes = await Promise.all([1, 2, 3, 4].map(() => env.runner({ hooks: { at: () => sleep(50) } }).run(jobId)));
      assert.deepEqual(outcomes.sort(), ['activated', 'busy', 'busy', 'busy']);
      assert.deepEqual(await tenantDatabases(tenantId), { databases: 1, roles: 2 });
    });

    it('a writer with a stale version changes nothing and records no failure', async () => {
      const { jobId } = await env.register();
      const hooks = { at: async (p: string, s: ProvisioningStep) => {
        if (p === 'after' && s === 'db_created') await env.prisma.client.tenantProvisioningJob.update({ where: { id: jobId }, data: { version: { increment: 1 } } });
      } };
      assert.equal(await env.runner({ hooks }).run(jobId), 'busy');
      const j = await env.job(jobId);
      assert.deepEqual([j.state, j.lastError], ['pending', null]);
      assert.equal(await env.runner().run(jobId), 'activated');
    });

    it('the job deadline stops further steps', async () => {
      const { jobId } = await env.register();
      assert.equal(await env.runner({ settings: { jobTimeoutMs: 1000 }, hooks: { at: async (p: string, s: ProvisioningStep) => { if (p === 'after' && s === 'db_created') await sleep(1100); } } }).run(jobId), 'retry');
      assert.match((await env.job(jobId)).lastError!, /TIMEOUT/);
    });

    it('duplicate and concurrent registrations: the slug is normalised and unique', async () => {
      const slug = `dup-${randomBytes(3).toString('hex')}`;
      const codes = (await Promise.all([slug, ` ${slug.toUpperCase()} `, slug, slug].map((s) => env.http.post('/platform/tenants').set('Cookie', env.cookie).send(env.body(s))))).map((r) => r.status).sort();
      assert.deepEqual(codes, [201, 409, 409, 409]);
      assert.equal(await env.prisma.client.tenantProvisioningJob.count({ where: { tenant: { slug } } }), 1);
    });

    it('a record-only tenant can be provisioned later, once', async () => {
      const { slug, name, ownerEmail, registration } = env.body();
      const t = await env.http.post('/platform/tenants').set('Cookie', env.cookie).send({ slug, name, ownerEmail }).expect(201);
      assert.equal(t.body.provisioning, undefined);
      const url = `/platform/tenants/${t.body.id}/provisioning`;
      await env.http.post(url).set('Cookie', env.readerCookie).send(registration).expect(403);
      const codes = (await Promise.all([1, 2].map(() => env.http.post(url).set('Cookie', env.cookie).send(registration)))).map((r) => r.status).sort();
      assert.deepEqual(codes, [202, 409]);
    });

    it('validates registration input', async () => {
      const post = (mutate: (b: ReturnType<ProvisioningEnv['body']>) => unknown) => {
        const b = env.body();
        mutate(b);
        return env.http.post('/platform/tenants').set('Cookie', env.cookie).send(b).expect(400);
      };
      await post((b) => { b.registration.admin.password = 'short'; });
      await post((b) => { b.registration.admin.username = 'has space'; });
      await post((b) => { b.registration.branch.code = 'a b'; });
      await post((b) => { delete (b.registration as { admin?: unknown }).admin; });
    });
  });

  it('upgrades a populated Phase 4 platform database without losing rows', async () => {
    const db = await createEmptyDb();
    const sql = (m: string) => readFileSync(`prisma/platform/migrations/${m}/migration.sql`, 'utf8');
    try {
      await withClient(db.url, async (c) => {
        await c.query(sql('20261221000000_init'));
        // includes a live tenant without provisioned_at, which the NOT VALID check must tolerate
        await c.query(`INSERT INTO tenants (id, slug, name, owner_email, status, updated_at) VALUES (gen_random_uuid(), 'legacy', 'L', 'a@b.c', 'active', now())`);
        await c.query(`INSERT INTO tenant_database_connections (id, tenant_id, host, database_name, db_user, password_enc, updated_at) SELECT gen_random_uuid(), id, 'h', 'd', 'u', 'x', now() FROM tenants`);
        await c.query(`INSERT INTO tenant_provisioning_jobs (id, tenant_id, updated_at) SELECT gen_random_uuid(), id, now() FROM tenants`);
        await c.query(sql('20261222000000_tenant_provisioning'));
        assert.equal((await c.query('SELECT count(*)::int n FROM tenant_provisioning_jobs WHERE version = 1 AND completed_step = \'pending\'')).rows[0].n, 1);
      });
    } finally { await db.drop(); }
  });
});
