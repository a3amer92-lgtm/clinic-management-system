import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createTestDb, type TestDb } from './test-db.js';

export interface PlatformTestApp { app: INestApplication; db: TestDb; close(): Promise<void> }

/** Boots the real application (full pipeline) against a freshly migrated throwaway database. */
export async function bootPlatformApp(overrides: Record<string, string> = {}, createDb: () => Promise<TestDb> = createTestDb): Promise<PlatformTestApp> {
  const db = await createDb();
  Object.assign(process.env, { NODE_ENV: 'test', LOG_LEVEL: 'silent', CORS_ORIGINS: '', DATABASE_URL_PLATFORM: db.url, ...overrides });
  // Imported after env is set: ConfigModule.forRoot reads process.env when AppModule is evaluated.
  const { AppModule } = await import(`../../src/app.module.js?${Date.now()}${Math.random()}`);
  const { setupApp } = await import('../../src/setup-app.js');
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = mod.createNestApplication();
  setupApp(app);
  await app.init();
  return { app, db, close: async () => { await app.close(); await db.drop(); } };
}
