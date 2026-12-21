import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/platform/client.js';
import { createTestDb, withClient, type TestDb } from './helpers/test-db.js';

describe('platform schema (real PostgreSQL, migration SQL applied)', () => {
  let db: TestDb;
  let prisma: PrismaClient;
  before(async () => {
    db = await createTestDb();
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: db.url, max: 2 }) });
  });
  after(async () => { await prisma.$disconnect(); await db.drop(); });

  const sqlFails = (sql: string, pattern: RegExp) => withClient(db.url, async (c) => {
    await assert.rejects(() => c.query(sql), pattern);
  });

  it('creates all 16 platform tables and no tenant operational tables', async () => {
    const rows = await withClient(db.url, (c) => c.query("select table_name from information_schema.tables where table_schema='public' order by 1"));
    const names = rows.rows.map((r) => r.table_name as string);
    assert.equal(names.length, 16);
    for (const forbidden of ['patients', 'employees', 'visits', 'payroll_runs']) assert.ok(!names.includes(forbidden));
  });

  it('matches the Prisma schema: every model can be queried (column drift check)', async () => {
    const models = ['tenant', 'tenantDatabaseConnection', 'subscriptionPlan', 'planFeature', 'subscription', 'subscriptionEvent', 'subscriptionInvoice',
      'subscriptionPayment', 'platformUser', 'platformRole', 'platformPermission', 'platformRolePermission', 'platformUserRole', 'tenantProvisioningJob',
      'platformAuditLog', 'platformSession'] as const;
    for (const m of models) assert.equal(await (prisma[m] as unknown as { count(): Promise<number> }).count(), 0, m);
  });

  it('enforces unique slug, slug format and tenant defaults', async () => {
    const t = await prisma.tenant.create({ data: { slug: 'alpha-clinic', name: 'Alpha', ownerEmail: 'o@a.test' } });
    assert.equal(t.status, 'provisioning');
    await assert.rejects(() => prisma.tenant.create({ data: { slug: 'alpha-clinic', name: 'Dup', ownerEmail: 'o@b.test' } }), /Unique|unique/);
    await sqlFails(`insert into tenants(id,slug,name,owner_email,updated_at) values (gen_random_uuid(),'Bad_Slug','x','a@b.c',now())`, /tenants_slug_format_chk/);
    await sqlFails(`insert into tenants(id,slug,name,owner_email,updated_at) values (gen_random_uuid(),'-bad','x','a@b.c',now())`, /tenants_slug_format_chk/);
  });

  it('allows only one live subscription per tenant', async () => {
    const t = await prisma.tenant.create({ data: { slug: 'beta-clinic', name: 'Beta', ownerEmail: 'o@beta.test' } });
    const plan = await prisma.subscriptionPlan.create({ data: { code: 'basic-m', name: 'Basic', interval: 'month', price: '100.00' } });
    const base = { tenantId: t.id, planId: plan.id, periodStart: new Date('2026-01-01'), periodEnd: new Date('2026-02-01') };
    const first = await prisma.subscription.create({ data: { ...base, status: 'active' } });
    await assert.rejects(() => prisma.subscription.create({ data: { ...base, status: 'trialing' } }), /Unique|unique/);
    await prisma.subscription.update({ where: { id: first.id }, data: { status: 'expired' } });
    await prisma.subscription.create({ data: { ...base, status: 'active' } }); // allowed once the previous one is no longer live
    await assert.rejects(() => prisma.subscription.create({ data: { ...base, tenantId: t.id, periodEnd: new Date('2025-12-01'), status: 'cancelled' } }), /subscriptions_period_chk|check/i);
  });

  it('keeps subscription_events and platform_audit_logs append-only', async () => {
    const t = await prisma.tenant.findUniqueOrThrow({ where: { slug: 'beta-clinic' } });
    const sub = await prisma.subscription.findFirstOrThrow({ where: { tenantId: t.id } });
    const ev = await prisma.subscriptionEvent.create({ data: { subscriptionId: sub.id, type: 'created' } });
    const log = await prisma.platformAuditLog.create({ data: { action: 'test.action', tenantId: t.id } });
    await assert.rejects(() => prisma.subscriptionEvent.update({ where: { id: ev.id }, data: { type: 'x' } }), /append-only/);
    await assert.rejects(() => prisma.subscriptionEvent.delete({ where: { id: ev.id } }), /append-only/);
    await assert.rejects(() => prisma.platformAuditLog.update({ where: { id: log.id }, data: { action: 'x' } }), /append-only/);
    await assert.rejects(() => prisma.platformAuditLog.delete({ where: { id: log.id } }), /append-only/);
    // history also protects its parents from deletion
    await assert.rejects(() => prisma.tenant.delete({ where: { id: t.id } }), /Foreign key|constraint/i);
  });

  it('validates plan, invoice and payment amounts and plan feature uniqueness', async () => {
    await assert.rejects(() => prisma.subscriptionPlan.create({ data: { code: 'neg', name: 'N', interval: 'year', price: '-1' } }), /price_chk|check/i);
    const plan = await prisma.subscriptionPlan.findUniqueOrThrow({ where: { code: 'basic-m' } });
    await prisma.planFeature.create({ data: { planId: plan.id, featureKey: 'payroll' } });
    await assert.rejects(() => prisma.planFeature.create({ data: { planId: plan.id, featureKey: 'payroll' } }), /Unique|unique/);
    const sub = await prisma.subscription.findFirstOrThrow({ where: { status: 'active' } });
    const inv = await prisma.subscriptionInvoice.create({ data: { subscriptionId: sub.id, number: 'INV-1', amount: '100.00', currency: 'EGP', periodStart: sub.periodStart, periodEnd: sub.periodEnd } });
    await assert.rejects(() => prisma.subscriptionPayment.create({ data: { invoiceId: inv.id, provider: 'manual', providerRef: 'r1', amount: '0', idempotencyKey: 'k0' } }), /amount_chk|check/i);
    await prisma.subscriptionPayment.create({ data: { invoiceId: inv.id, provider: 'manual', providerRef: 'r1', amount: '100.00', idempotencyKey: 'k1' } });
    await assert.rejects(() => prisma.subscriptionPayment.create({ data: { invoiceId: inv.id, provider: 'manual', providerRef: 'r1', amount: '5', idempotencyKey: 'k2' } }), /Unique|unique/);
    await assert.rejects(() => prisma.subscriptionPayment.create({ data: { invoiceId: inv.id, provider: 'manual', providerRef: 'r9', amount: '5', idempotencyKey: 'k1' } }), /Unique|unique/);
  });

  it('allows at most one open provisioning job per tenant', async () => {
    const t = await prisma.tenant.create({ data: { slug: 'gamma-clinic', name: 'Gamma', ownerEmail: 'o@g.test' } });
    const job = await prisma.tenantProvisioningJob.create({ data: { tenantId: t.id } });
    await assert.rejects(() => prisma.tenantProvisioningJob.create({ data: { tenantId: t.id } }), /Unique|unique/);
    await prisma.tenantProvisioningJob.update({ where: { id: job.id }, data: { state: 'failed' } });
    await prisma.tenantProvisioningJob.create({ data: { tenantId: t.id } }); // retry after a failed job is allowed
  });

  it('restricts database connection records (pool_max range, one per tenant, unique database name)', async () => {
    const t = await prisma.tenant.findUniqueOrThrow({ where: { slug: 'gamma-clinic' } });
    const conn = { host: 'db', dbUser: 'u', passwordEnc: 'ciphertext' };
    await assert.rejects(() => prisma.tenantDatabaseConnection.create({ data: { ...conn, tenantId: t.id, databaseName: 'clinic_t_1', poolMax: 0 } }), /pool_max_chk|check/i);
    await prisma.tenantDatabaseConnection.create({ data: { ...conn, tenantId: t.id, databaseName: 'clinic_t_1' } });
    await assert.rejects(() => prisma.tenantDatabaseConnection.create({ data: { ...conn, tenantId: t.id, databaseName: 'clinic_t_2' } }), /Unique|unique/);
  });
});
