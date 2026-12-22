import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { assertLeastPrivilege } from '../src/platform/prisma/least-privilege.js';
import { bootProvisioning, type ProvisioningEnv } from './helpers/provisioning-env.js';
import { ADMIN_DB_URL, createSplitRoleDb, withClient } from './helpers/test-db.js';

describe('platform API running as an unprivileged role', () => {
  let env: ProvisioningEnv;
  let db: Awaited<ReturnType<typeof createSplitRoleDb>>;
  before(async () => { env = await bootProvisioning(async () => (db = await createSplitRoleDb())); });
  after(async () => { await env.close(); });

  const asApi = (sql: string) => withClient(db.url, (c) => c.query(sql));
  const retry = (id: string) => env.http.post(`/platform/tenants/${id}/provisioning/retry`).set('Cookie', env.cookie);

  it('passes the production start-up check; migration, owner-like and superuser roles do not', async () => {
    await assertLeastPrivilege(db.url);
    await assert.rejects(() => assertLeastPrivilege(db.migratorUrl), /owns platform tables/);
    await assert.rejects(() => assertLeastPrivilege(ADMIN_DB_URL.replace(/\/postgres$/, `/${db.name}`)), /administrative privileges/);
    const unreachable = 'postgresql://someone:hunter2@127.0.0.1:1/x';
    await assert.rejects(() => assertLeastPrivilege(unreachable), (e: Error) => /Cannot verify/.test(e.message) && !e.message.includes('hunter2'));
  });

  it('holds no administrative ability', async () => {
    for (const sql of [
      'CREATE DATABASE nope', 'CREATE ROLE nope', 'CREATE TABLE nope (i int)', 'DROP TABLE tenants', 'TRUNCATE tenants',
      'ALTER TABLE tenants ADD COLUMN nope int', 'ALTER TABLE platform_audit_logs DISABLE TRIGGER ALL', 'CREATE SCHEMA nope',
      `UPDATE platform_audit_logs SET action = 'x'`, 'DELETE FROM tenant_provisioning_events', 'DELETE FROM subscription_events',
      `SET ROLE ${new URL(db.migratorUrl).username}`,
    ]) {
      await assert.rejects(() => asApi(sql), /permission denied|must be owner|must be able to SET ROLE/, sql);
    }
  });

  it('performs normal operations: sign-in, plans, registration, provisioning, retry, cleanup', async () => {
    await env.http.get('/platform/tenants').set('Cookie', env.cookie).expect(200);
    const plan = await env.http.post('/platform/plans').set('Cookie', env.cookie)
      .send({ code: 'basic', name: 'Basic', price: 10, currency: 'USD', interval: 'month', features: [{ featureKey: 'reports' }] });
    assert.equal(plan.status, 201, JSON.stringify(plan.body));

    // Plan update replaces features (the API's one bulk DELETE).
    await env.http.patch(`/platform/plans/${plan.body.id}`).set('Cookie', env.cookie).send({ features: [] }).expect(200);

    const { tenantId, jobId } = await env.register();
    const boom = { at: (p: string, s: string) => { if (p === 'before' && s === 'activated') throw new Error('x'); } };
    for (let i = 0; i < 3; i++) await env.runner({ hooks: boom }).run(jobId);
    await env.runner().cleanup(tenantId);
    await retry(tenantId).expect(202);
    assert.equal(await env.runner().run(jobId), 'activated');
    await env.http.get(`/platform/tenants/${tenantId}/provisioning`).set('Cookie', env.cookie).expect(200);
    await env.http.patch(`/platform/tenants/${tenantId}/status`).set('Cookie', env.cookie).send({ status: 'suspended' }).expect(200);
    await env.http.post('/platform/auth/logout').set('Cookie', env.readerCookie).expect((r) => assert.ok(r.status < 300, String(r.status)));
  });

  it('a tenant role cannot connect to the platform database', async () => {
    const { tenantId } = (await env.prisma.client.tenantDatabaseConnection.findFirstOrThrow());
    const c = await env.credentials(tenantId);
    for (const who of ['app', 'owner'] as const) {
      const url = env.admin.connectionString({ ...c, databaseName: db.name }, who);
      await assert.rejects(() => withClient(url, async () => undefined), /permission denied for database/);
    }
  });
});
