/**
 * Child process for the crash test: a real BullMQ worker that stops dead after creating the database
 * (before recording it). The parent then SIGKILLs it. Configuration arrives in the environment.
 */
import { ConfigService } from '@nestjs/config';
import { PlatformPrismaService } from '../../src/platform/prisma/platform-prisma.service.js';
import { CredentialCipher } from '../../src/provisioning/credential-cipher.js';
import { ProvisioningQueueService } from '../../src/provisioning/provisioning-queue.service.js';
import { ProvisioningRunner } from '../../src/provisioning/provisioning-runner.js';
import { TenantDatabaseAdminService } from '../../src/tenant-database/tenant-database-admin.service.js';
import { TenantMigrator } from '../../src/tenant-database/tenant-migrator.js';

const config = new ConfigService(JSON.parse(process.env.CRASH_CONFIG!)) as never;
const c = JSON.parse(process.env.CRASH_CONFIG!) as Record<string, string>;
const prisma = new PlatformPrismaService(config);
const runner = new ProvisioningRunner(
  prisma, new TenantDatabaseAdminService(c.TENANT_DB_ADMIN_URL), new TenantMigrator(), () => new CredentialCipher(c.TENANT_DB_ENCRYPTION_KEY!),
  { platformUrl: c.DATABASE_URL_PLATFORM!, backoffMs: 50, jobTimeoutMs: 60_000, statementTimeoutMs: 20_000 },
  { at: async (point, step) => { if (point === 'after' && step === 'db_created') { process.send!('hung'); await new Promise(() => undefined); } } },
);
void new ProvisioningQueueService(config, prisma, runner).start();
