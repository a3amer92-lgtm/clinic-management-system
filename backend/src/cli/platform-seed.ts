import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { validateEnv } from '../core/config/env.validation.js';
import { PlatformSeedService } from '../platform/auth/platform-seed.service.js';
import { PlatformModule } from '../platform/platform.module.js';

@Module({ imports: [ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }), PlatformModule] })
class PlatformCliModule {}

/**
 * Seeds platform permissions/roles and creates the first super admin.
 * Credentials come from PLATFORM_ADMIN_EMAIL / PLATFORM_ADMIN_PASSWORD (>= 12 chars) / PLATFORM_ADMIN_NAME (optional).
 * An existing admin is never modified. The password is never printed.
 */
async function main() {
  const email = process.env.PLATFORM_ADMIN_EMAIL?.trim();
  const password = process.env.PLATFORM_ADMIN_PASSWORD;
  const name = process.env.PLATFORM_ADMIN_NAME?.trim() || 'Platform Admin';
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('PLATFORM_ADMIN_EMAIL is missing or invalid');
  if (!password || password.length < 12) throw new Error('PLATFORM_ADMIN_PASSWORD is missing or shorter than 12 characters');

  const app = await NestFactory.createApplicationContext(PlatformCliModule, { logger: ['error', 'warn'] });
  try {
    const result = await app.get(PlatformSeedService).ensureSuperAdmin(email, name, password);
    console.log(result === 'created' ? `Platform admin created: ${email}` : `Platform admin already exists (unchanged): ${email}`);
  } finally {
    await app.close();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : 'Seeding failed');
  process.exit(1);
});
