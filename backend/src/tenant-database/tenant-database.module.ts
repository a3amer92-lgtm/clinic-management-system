import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvVars } from '../core/config/env.validation.js';
import { TenantDatabaseAdminService } from './tenant-database-admin.service.js';
import { TenantMigrator } from './tenant-migrator.js';

/** Physical tenant-database primitives, orchestrated by the provisioning workflow (src/provisioning). */
@Module({
  providers: [
    { provide: TenantMigrator, inject: [ConfigService], useFactory: (c: ConfigService<EnvVars, true>) => new TenantMigrator(undefined, { statementTimeoutMs: c.get('PROVISIONING_STATEMENT_TIMEOUT_MS', { infer: true }) }) },
    { provide: TenantDatabaseAdminService, inject: [ConfigService], useFactory: (c: ConfigService<EnvVars, true>) => new TenantDatabaseAdminService(c.get('TENANT_DB_ADMIN_URL', { infer: true }) || undefined, { statementTimeoutMs: c.get('PROVISIONING_STATEMENT_TIMEOUT_MS', { infer: true }) }) },
  ],
  exports: [TenantMigrator, TenantDatabaseAdminService],
})
export class TenantDatabaseModule {}
