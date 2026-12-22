import { defineConfig } from 'prisma/config';

// Platform database CLI config. Usage: npx prisma <cmd> --config prisma.platform.config.ts
// Migrations use the migration role (DATABASE_URL_PLATFORM_MIGRATE); the runtime URL is only a development fallback.
export default defineConfig({
  schema: 'prisma/platform/schema.prisma',
  migrations: { path: 'prisma/platform/migrations' },
  datasource: { url: process.env.DATABASE_URL_PLATFORM_MIGRATE || process.env.DATABASE_URL_PLATFORM || '', shadowDatabaseUrl: process.env.SHADOW_DATABASE_URL },
});
