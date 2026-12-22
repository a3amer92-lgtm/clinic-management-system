import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { parseArgs } from 'node:util';
import { validateEnv } from '../core/config/env.validation.js';
import { PlatformPrismaService } from '../platform/prisma/platform-prisma.service.js';
import { ProvisioningModule } from '../provisioning/provisioning.module.js';
import { ProvisioningRunner } from '../provisioning/provisioning-runner.js';

@Module({ imports: [ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }), ProvisioningModule] })
class CleanupCliModule {}

/**
 * DESTRUCTIVE: drops the database and roles of a FAILED, never-activated provisioning.
 *   npm run provisioning:cleanup -- --tenant <slug> --confirm <slug>
 * Afterwards a retry from the platform API starts from an empty state.
 */
async function main() {
  const { values } = parseArgs({ options: { tenant: { type: 'string' }, confirm: { type: 'string' } } });
  if (!values.tenant || values.confirm !== values.tenant) {
    throw new Error('Usage: --tenant <slug> --confirm <same slug>. This permanently drops the tenant database.');
  }
  const app = await NestFactory.createApplicationContext(CleanupCliModule, { logger: ['error', 'warn'] });
  try {
    const tenant = await app.get(PlatformPrismaService).client.tenant.findUnique({ where: { slug: values.tenant } });
    if (!tenant) throw new Error('Tenant not found');
    await app.get(ProvisioningRunner).cleanup(tenant.id);
    console.log(`Cleaned up the failed provisioning of "${tenant.slug}"`);
  } finally {
    await app.close();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : 'Cleanup failed');
  process.exit(1);
});
