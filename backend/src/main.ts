import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module.js';
import { setupApp } from './setup-app.js';
import { ProvisioningQueueService } from './provisioning/provisioning-queue.service.js';
import type { EnvVars } from './core/config/env.validation.js';
import { assertLeastPrivilege } from './platform/prisma/least-privilege.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.enableShutdownHooks();
  setupApp(app);
  const config = app.get<ConfigService<EnvVars, true>>(ConfigService);
  const port = config.get('PORT', { infer: true });
  const platformUrl = config.get('DATABASE_URL_PLATFORM', { infer: true });
  if (config.get('NODE_ENV', { infer: true }) === 'production' && platformUrl) await assertLeastPrivilege(platformUrl);
  await app.listen(port);
  await app.get(ProvisioningQueueService, { strict: false }).start();
}

bootstrap().catch((err: unknown) => {
  // Config errors list variable names only (see env.validation.ts); never print env values.
  console.error(err instanceof Error ? err.message : 'Failed to start');
  process.exit(1);
});
