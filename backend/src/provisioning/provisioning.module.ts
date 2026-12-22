import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvVars } from '../core/config/env.validation.js';
import { PasswordService } from '../platform/auth/password.service.js';
import { PlatformPrismaModule } from '../platform/prisma/platform-prisma.module.js';
import { PlatformPrismaService } from '../platform/prisma/platform-prisma.service.js';
import { TenantDatabaseAdminService } from '../tenant-database/tenant-database-admin.service.js';
import { TenantDatabaseModule } from '../tenant-database/tenant-database.module.js';
import { TenantMigrator } from '../tenant-database/tenant-migrator.js';
import { CredentialCipher } from './credential-cipher.js';
import { ProvisioningQueueService } from './provisioning-queue.service.js';
import { ProvisioningRunner } from './provisioning-runner.js';
import { ProvisioningService } from './provisioning.service.js';

export function cipherFromConfig(config: ConfigService<EnvVars, true>): CredentialCipher {
  const previous = config.get('TENANT_DB_ENCRYPTION_KEYS_PREVIOUS', { infer: true });
  return new CredentialCipher(config.get('TENANT_DB_ENCRYPTION_KEY', { infer: true }) ?? '', previous ? previous.split(',') : []);
}

@Module({
  imports: [PlatformPrismaModule, TenantDatabaseModule],
  providers: [
    PasswordService,
    {
      provide: ProvisioningRunner,
      inject: [PlatformPrismaService, TenantDatabaseAdminService, TenantMigrator, ConfigService],
      useFactory: (prisma: PlatformPrismaService, admin: TenantDatabaseAdminService, migrator: TenantMigrator, c: ConfigService<EnvVars, true>) =>
        new ProvisioningRunner(prisma, admin, migrator, () => cipherFromConfig(c), {
          platformUrl: c.get('DATABASE_URL_PLATFORM', { infer: true }) ?? '',
          backoffMs: c.get('PROVISIONING_BACKOFF_MS', { infer: true }),
          jobTimeoutMs: c.get('PROVISIONING_JOB_TIMEOUT_MS', { infer: true }),
          statementTimeoutMs: c.get('PROVISIONING_STATEMENT_TIMEOUT_MS', { infer: true }),
        }),
    },
    ProvisioningQueueService,
    ProvisioningService,
  ],
  exports: [ProvisioningService, ProvisioningQueueService, ProvisioningRunner],
})
export class ProvisioningModule {}
