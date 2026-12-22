import { randomBytes } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import request from 'supertest';
import { PasswordService } from '../../src/platform/auth/password.service.js';
import { PlatformSeedService } from '../../src/platform/auth/platform-seed.service.js';
import { PlatformPrismaService } from '../../src/platform/prisma/platform-prisma.service.js';
import { CredentialCipher } from '../../src/provisioning/credential-cipher.js';
import { ProvisioningRunner, type ProvisioningHooks, type RunnerSettings } from '../../src/provisioning/provisioning-runner.js';
import { TenantDatabaseAdminService } from '../../src/tenant-database/tenant-database-admin.service.js';
import { TenantMigrator } from '../../src/tenant-database/tenant-migrator.js';
import { bootPlatformApp } from './platform-app.js';
import { ADMIN_DB_URL, type TestDb } from './test-db.js';

export const REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://127.0.0.1:6379';
export const ADMIN_PASSWORD = 'Initial-Admin-Passw0rd!';

export interface RunnerOptions {
  hooks?: ProvisioningHooks; adminUrl?: string; migrationsDir?: string; encryptionKey?: string; settings?: Partial<RunnerSettings>;
}

export async function bootProvisioning(createDb?: () => Promise<TestDb>) {
  const key = randomBytes(32).toString('base64');
  const prefix = `test-${randomBytes(4).toString('hex')}`;
  const t = await bootPlatformApp({
    TENANT_DB_ADMIN_URL: ADMIN_DB_URL, TENANT_DB_ENCRYPTION_KEY: key, REDIS_URL, PROVISIONING_QUEUE_PREFIX: prefix,
    PROVISIONING_MAX_ATTEMPTS: '3', PROVISIONING_BACKOFF_MS: '50', PROVISIONING_RECONCILE_MS: '500',
  }, createDb);
  const prisma = t.app.get(PlatformPrismaService, { strict: false });
  const seed = t.app.get(PlatformSeedService, { strict: false });
  await seed.ensureSuperAdmin('root@platform.test', 'Root', 'Root-Password-123!');
  const perm = await prisma.client.platformPermission.findUniqueOrThrow({ where: { key: 'platform.tenants.read' } });
  await prisma.client.platformUser.create({
    data: {
      email: 'reader@platform.test', name: 'Reader', passwordHash: await new PasswordService().hash('Reader-Password-123!'),
      roles: { create: { role: { create: { name: 'reader', permissions: { create: { permissionId: perm.id } } } } } },
    },
  });
  const http = request(t.app.getHttpServer());
  const login = async (email: string, password: string) =>
    (await http.post('/platform/auth/login').send({ email, password }).expect(200)).headers['set-cookie']![0]!.split(';')[0]!;
  const cookie = await login('root@platform.test', 'Root-Password-123!');
  const readerCookie = await login('reader@platform.test', 'Reader-Password-123!');

  const admin = new TenantDatabaseAdminService(ADMIN_DB_URL);
  const cipher = new CredentialCipher(key);
  const runner = (o: RunnerOptions = {}) => new ProvisioningRunner(
    prisma,
    new TenantDatabaseAdminService(o.adminUrl ?? ADMIN_DB_URL),
    new TenantMigrator(o.migrationsDir, { statementTimeoutMs: o.settings?.statementTimeoutMs ?? 20_000 }),
    () => (o.encryptionKey === undefined ? cipher : new CredentialCipher(o.encryptionKey)),
    { platformUrl: t.db.url, backoffMs: 50, jobTimeoutMs: 60_000, statementTimeoutMs: 20_000, ...o.settings },
    o.hooks,
  );

  let n = 0;
  const body = (slug = `org-${++n}-${randomBytes(2).toString('hex')}`) => ({
    slug, name: `Organisation ${slug}`, ownerEmail: 'owner@org.test', country: 'EG',
    registration: { branch: { code: 'MAIN', name: 'الفرع الرئيسي' }, admin: { username: 'Admin.User', displayName: 'First Admin', password: ADMIN_PASSWORD } },
  });
  const register = async (slug?: string) => {
    const r = await http.post('/platform/tenants').set('Cookie', cookie).send(body(slug)).expect(201);
    return { tenantId: r.body.id as string, jobId: r.body.provisioning.jobId as string, response: r.body };
  };
  const job = (id: string) => prisma.client.tenantProvisioningJob.findUniqueOrThrow({ where: { id }, include: { tenant: true } });
  const credentials = async (tenantId: string) => {
    const r = await prisma.client.tenantDatabaseConnection.findUniqueOrThrow({ where: { tenantId } });
    return {
      row: r, databaseName: r.databaseName, host: r.host, port: r.port, ownerRole: r.ownerUser!, appRole: r.dbUser,
      ownerPassword: cipher.decrypt(r.ownerPasswordEnc!, { tenantId, purpose: 'owner' }),
      appPassword: cipher.decrypt(r.passwordEnc, { tenantId, purpose: 'app' }),
    };
  };
  const waitFor = async (jobId: string, state: string, ms = 30_000) => {
    const end = Date.now() + ms;
    for (;;) {
      const j = await job(jobId);
      if (j.state === state) return j;
      if (Date.now() > end) throw new Error(`job is ${j.state} (${j.lastError}), expected ${state}`);
      await sleep(100);
    }
  };

  const close = async () => {
    for (const c of await prisma.client.tenantDatabaseConnection.findMany()) {
      await admin.drop({ databaseName: c.databaseName, ownerRole: c.ownerUser!, appRole: c.dbUser });
    }
    const redis = new Redis(REDIS_URL);
    const keys = await redis.keys(`${prefix}:*`);
    if (keys.length) await redis.del(...keys);
    redis.disconnect();
    await t.close();
  };

  return { ...t, key, prefix, prisma, http, cookie, readerCookie, admin, cipher, runner, body, register, job, credentials, waitFor, close };
}

export type ProvisioningEnv = Awaited<ReturnType<typeof bootProvisioning>>;
