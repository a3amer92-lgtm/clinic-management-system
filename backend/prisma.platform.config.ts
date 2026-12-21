import { defineConfig } from 'prisma/config';

// Platform database CLI config. Usage: npx prisma <cmd> --config prisma.platform.config.ts
export default defineConfig({
  schema: 'prisma/platform/schema.prisma',
  migrations: { path: 'prisma/platform/migrations' },
  datasource: { url: process.env.DATABASE_URL_PLATFORM ?? '' },
});
