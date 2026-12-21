import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import request from 'supertest';
import { PlatformAuthService, MAX_FAILED_ATTEMPTS } from '../src/platform/auth/platform-auth.service.js';
import { PlatformPrismaService } from '../src/platform/prisma/platform-prisma.service.js';
import { PlatformSeedService } from '../src/platform/auth/platform-seed.service.js';
import { PasswordService } from '../src/platform/auth/password.service.js';
import { bootPlatformApp, type PlatformTestApp } from './helpers/platform-app.js';

const ADMIN = { email: 'root@platform.test', password: 'correct horse battery staple' };

describe('platform administration API (real PostgreSQL, real pipeline)', () => {
  let t: PlatformTestApp;
  let http: ReturnType<typeof request>;
  let adminCookie: string;
  let readerCookie: string;

  /** Obtain a session through the service (not HTTP) so the per-IP login throttle is not consumed by fixtures. */
  async function sessionCookie(email: string, password: string) {
    const { token } = await t.app.get(PlatformAuthService).login(email, password, {});
    return `psid=${token}`;
  }

  before(async () => {
    t = await bootPlatformApp();
    http = request(t.app.getHttpServer());
    const seed = t.app.get(PlatformSeedService);
    assert.equal(await seed.ensureSuperAdmin(ADMIN.email, 'Root', ADMIN.password), 'created');
    // a user holding only read permissions
    const prisma = t.app.get(PlatformPrismaService).client;
    const role = await prisma.platformRole.create({ data: { name: 'reader' } });
    const perm = await prisma.platformPermission.findUniqueOrThrow({ where: { key: 'platform.tenants.read' } });
    await prisma.platformRolePermission.create({ data: { roleId: role.id, permissionId: perm.id } });
    await prisma.platformUser.create({ data: { email: 'reader@platform.test', name: 'R', passwordHash: await t.app.get(PasswordService).hash('reader-password-123'), roles: { create: { roleId: role.id } } } });
    adminCookie = await sessionCookie(ADMIN.email, ADMIN.password);
    readerCookie = await sessionCookie('reader@platform.test', 'reader-password-123');
  });
  after(async () => { await t.close(); });

  it('seeding is idempotent and never overwrites an existing admin password', async () => {
    const seed = t.app.get(PlatformSeedService);
    assert.equal(await seed.ensureSuperAdmin(ADMIN.email, 'Root', 'another password entirely'), 'exists');
    await sessionCookie(ADMIN.email, ADMIN.password); // original password still works
  });

  it('stores only an Argon2id hash, never the password', async () => {
    const u = await t.app.get(PlatformPrismaService).client.platformUser.findUniqueOrThrow({ where: { email: ADMIN.email } });
    assert.match(u.passwordHash, /^\$argon2id\$/);
    assert.ok(!u.passwordHash.includes(ADMIN.password));
  });

  it('rejects unauthenticated and forged-cookie requests', async () => {
    await http.get('/platform/tenants').expect(401);
    await http.get('/platform/tenants').set('Cookie', 'psid=' + 'x'.repeat(43)).expect(401);
    await http.get('/platform/auth/me').expect(401);
  });

  it('HTTP login sets an httpOnly, SameSite=Strict cookie and returns no token in the body', async () => {
    const r = await http.post('/platform/auth/login').send(ADMIN).expect(200);
    assert.ok(!JSON.stringify(r.body).includes('psid'));
    const cookie = (r.headers['set-cookie'] as unknown as string[])[0]!;
    assert.match(cookie, /^psid=/);
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Strict/i);
    const me = await http.get('/platform/auth/me').set('Cookie', cookie.split(';')[0]!).expect(200);
    assert.equal(me.body.email, ADMIN.email);
    assert.ok(me.body.permissions.includes('platform.tenants.write'));
  });

  it('wrong password and unknown user give the same generic 401', async () => {
    const a = await http.post('/platform/auth/login').send({ email: ADMIN.email, password: 'nope-nope-nope' }).expect(401);
    const b = await http.post('/platform/auth/login').send({ email: 'ghost@platform.test', password: 'nope-nope-nope' }).expect(401);
    assert.equal(a.body.message, b.body.message);
  });

  it('locks the account after repeated failures, even with the right password', async () => {
    const prisma = t.app.get(PlatformPrismaService).client;
    const auth = t.app.get(PlatformAuthService);
    await prisma.platformUser.create({ data: { email: 'lock@platform.test', name: 'L', passwordHash: await t.app.get(PasswordService).hash('lock-password-123') } });
    for (let i = 0; i < MAX_FAILED_ATTEMPTS; i++) await assert.rejects(() => auth.login('lock@platform.test', 'wrong-password-x', {}), /Invalid credentials/);
    await assert.rejects(() => auth.login('lock@platform.test', 'lock-password-123', {}), /temporarily locked/);
  });

  it('enforces permissions: reader can read tenants but not write', async () => {
    await http.get('/platform/tenants').set('Cookie', readerCookie).expect(200);
    await http.post('/platform/tenants').set('Cookie', readerCookie).send({ slug: 'x-clinic', name: 'X', ownerEmail: 'o@x.test' }).expect(403);
    await http.get('/platform/plans').set('Cookie', readerCookie).expect(403);
    await http.get('/platform/audit-logs').set('Cookie', readerCookie).expect(403);
  });

  it('plans: create with features, validate, update (replacing features), code immutable', async () => {
    const created = await http.post('/platform/plans').set('Cookie', adminCookie).send({
      code: 'pro-month', name: 'Pro', interval: 'month', price: 250.5, trialDays: 14, maxUsers: 20, maxBranches: 3,
      features: [{ featureKey: 'payroll' }, { featureKey: 'inventory', limitValue: 5 }],
    }).expect(201);
    assert.equal(created.body.features.length, 2);
    assert.equal(created.body.price, '250.5');
    await http.post('/platform/plans').set('Cookie', adminCookie).send({ code: 'pro-month', name: 'Dup', interval: 'month', price: 1 }).expect(409);
    await http.post('/platform/plans').set('Cookie', adminCookie).send({ code: 'bad', name: 'B', interval: 'week', price: 1 }).expect(400);
    await http.post('/platform/plans').set('Cookie', adminCookie).send({ code: 'neg-price', name: 'B', interval: 'month', price: -5 }).expect(400);
    await http.post('/platform/plans').set('Cookie', adminCookie).send({ code: 'dupf', name: 'B', interval: 'month', price: 1, features: [{ featureKey: 'a1' }, { featureKey: 'a1' }] }).expect(400);
    const upd = await http.patch(`/platform/plans/${created.body.id}`).set('Cookie', adminCookie).send({ price: 300, features: [{ featureKey: 'payroll' }] }).expect(200);
    assert.equal(upd.body.features.length, 1);
    await http.patch(`/platform/plans/${created.body.id}`).set('Cookie', adminCookie).send({ code: 'renamed' }).expect(400);
    await http.get('/platform/plans/not-a-uuid').set('Cookie', adminCookie).expect(400);
    await http.get('/platform/plans/00000000-0000-7000-8000-000000000000').set('Cookie', adminCookie).expect(404);
    const list = await http.get('/platform/plans?activeOnly=true').set('Cookie', adminCookie).expect(200);
    assert.equal(list.body.length, 1);
  });

  let tenantId: string;
  it('tenants: create starts inactive (provisioning) and never exposes connection data', async () => {
    const r = await http.post('/platform/tenants').set('Cookie', adminCookie).send({ slug: 'nile-clinic', name: 'Nile Clinic', ownerEmail: 'Owner@Nile.test', country: 'EG' }).expect(201);
    tenantId = r.body.id;
    assert.equal(r.body.status, 'provisioning');
    assert.equal(r.body.ownerEmail, 'owner@nile.test');
    const text = JSON.stringify(r.body);
    for (const k of ['passwordEnc', 'password_enc', 'databaseName', 'dbUser']) assert.ok(!text.includes(k), k);
    await http.post('/platform/tenants').set('Cookie', adminCookie).send({ slug: 'nile-clinic', name: 'Dup', ownerEmail: 'a@b.test' }).expect(409);
    await http.post('/platform/tenants').set('Cookie', adminCookie).send({ slug: 'Bad Slug!', name: 'X', ownerEmail: 'a@b.test' }).expect(400);
    await http.post('/platform/tenants').set('Cookie', adminCookie).send({ slug: 'okslug', name: 'X', ownerEmail: 'a@b.test', status: 'active' }).expect(400); // status cannot be injected
  });

  it('tenants: an unprovisioned tenant can be neither suspended nor activated by an admin', async () => {
    await http.patch(`/platform/tenants/${tenantId}/status`).set('Cookie', adminCookie).send({ status: 'active' }).expect(409);
    await http.patch(`/platform/tenants/${tenantId}/status`).set('Cookie', adminCookie).send({ status: 'suspended' }).expect(409);
    await http.patch(`/platform/tenants/${tenantId}/status`).set('Cookie', adminCookie).send({ status: 'failed' }).expect(400);
    const t1 = await http.get(`/platform/tenants/${tenantId}`).set('Cookie', adminCookie).expect(200);
    assert.equal(t1.body.status, 'provisioning');
  });

  it('tenants: suspend/reactivate works only after provisioning completed (simulated by the provisioning workflow)', async () => {
    const prisma = t.app.get(PlatformPrismaService).client;
    await prisma.tenant.update({ where: { id: tenantId }, data: { status: 'active', provisionedAt: new Date() } }); // what Phase 5 will do
    await http.patch(`/platform/tenants/${tenantId}/status`).set('Cookie', adminCookie).send({ status: 'suspended', reason: 'unpaid' }).expect(200);
    await http.patch(`/platform/tenants/${tenantId}/status`).set('Cookie', adminCookie).send({ status: 'suspended' }).expect(409);
    const back = await http.patch(`/platform/tenants/${tenantId}/status`).set('Cookie', adminCookie).send({ status: 'active' }).expect(200);
    assert.equal(back.body.status, 'active');
  });

  it('tenants: list is paginated and filterable', async () => {
    const r = await http.get('/platform/tenants?page=1&pageSize=1&status=active').set('Cookie', adminCookie).expect(200);
    assert.equal(r.body.items.length, 1);
    assert.equal(r.body.total, 1);
    await http.get('/platform/tenants?status=bogus').set('Cookie', adminCookie).expect(400);
  });

  it('records mutations in the append-only audit log without secrets', async () => {
    const r = await http.get('/platform/audit-logs?limit=200').set('Cookie', adminCookie).expect(200);
    const actions = r.body.map((l: { action: string }) => l.action);
    for (const a of ['platform.plan.create', 'platform.plan.update', 'platform.tenant.create', 'platform.tenant.suspend', 'platform.tenant.reactivate', 'platform.login.failed', 'platform.login.ok']) {
      assert.ok(actions.includes(a), `missing audit action ${a}`);
    }
    const blob = JSON.stringify(r.body);
    assert.ok(!blob.includes(ADMIN.password));
    assert.ok(!blob.includes('argon2'));
  });

  it('logout revokes the session server-side', async () => {
    const cookie = await sessionCookie(ADMIN.email, ADMIN.password);
    await http.get('/platform/auth/me').set('Cookie', cookie).expect(200);
    await http.post('/platform/auth/logout').set('Cookie', cookie).expect(204);
    await http.get('/platform/auth/me').set('Cookie', cookie).expect(401);
  });

  it('expired and disabled-user sessions are rejected', async () => {
    const prisma = t.app.get(PlatformPrismaService).client;
    const c1 = await sessionCookie(ADMIN.email, ADMIN.password);
    await prisma.platformSession.updateMany({ where: { tokenHash: (await import('node:crypto')).createHash('sha256').update(c1.slice(5)).digest('hex') }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await http.get('/platform/auth/me').set('Cookie', c1).expect(401);
    await prisma.platformUser.update({ where: { email: 'reader@platform.test' }, data: { status: 'disabled' } });
    await http.get('/platform/tenants').set('Cookie', readerCookie).expect(401);
  });

  it('readiness reports the platform database as up and /health stays DB-free', async () => {
    const r = await http.get('/health/ready').expect(200);
    assert.deepEqual(r.body, { status: 'ok', platformDb: 'up' });
    await http.get('/health').expect(200);
  });
});

describe('platform login throttling and DB outage', () => {
  it('throttles repeated login attempts per client (429 after 5/min)', async () => {
    const t = await bootPlatformApp();
    try {
      const http = request(t.app.getHttpServer());
      const codes: number[] = [];
      for (let i = 0; i < 7; i++) codes.push((await http.post('/platform/auth/login').send({ email: 'a@b.test', password: 'wrongwrong' })).status);
      assert.deepEqual(codes.slice(0, 5), [401, 401, 401, 401, 401]);
      assert.deepEqual(codes.slice(5), [429, 429]);
    } finally { await t.close(); }
  });

  it('readiness returns 503 without leaking connection details when the database is unreachable', async () => {
    const t = await bootPlatformApp({ DATABASE_URL_PLATFORM: 'postgresql://nobody:secretpw@127.0.0.1:1/none' });
    try {
      const r = await request(t.app.getHttpServer()).get('/health/ready').expect(503);
      const text = JSON.stringify(r.body);
      assert.ok(!text.includes('secretpw') && !text.includes('127.0.0.1'));
      await request(t.app.getHttpServer()).get('/health').expect(200);
    } finally { await t.close(); }
  });
});
