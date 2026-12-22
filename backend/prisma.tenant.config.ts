import { defineConfig } from 'prisma/config';

// Tenant database CLI config (one tenant database at a time).
// Usage: DATABASE_URL_TENANT=postgresql://... npx prisma <cmd> --config prisma.tenant.config.ts
export default defineConfig({
  schema: 'prisma/tenant/schema.prisma',
  migrations: { path: 'prisma/tenant/migrations' },
  datasource: { url: process.env.DATABASE_URL_TENANT ?? '', shadowDatabaseUrl: process.env.SHADOW_DATABASE_URL },
});
