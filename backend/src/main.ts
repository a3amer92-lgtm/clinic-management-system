import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module.js';
import { setupApp } from './setup-app.js';
import type { EnvVars } from './core/config/env.validation.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.enableShutdownHooks();
  setupApp(app);
  const port = app.get<ConfigService<EnvVars, true>>(ConfigService).get('PORT', { infer: true });
  await app.listen(port);
}

bootstrap().catch((err: unknown) => {
  // Config errors list variable names only (see env.validation.ts); never print env values.
  console.error(err instanceof Error ? err.message : 'Failed to start');
  process.exit(1);
});
