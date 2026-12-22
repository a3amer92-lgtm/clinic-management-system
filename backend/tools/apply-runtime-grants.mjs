// Applies prisma/platform/security/runtime-grants.sql as the migration role. Run from backend/ after every migration.
//   DATABASE_URL_PLATFORM_MIGRATE=... [PLATFORM_RUNTIME_ROLE=clinic_api] node tools/apply-runtime-grants.mjs
import { readFileSync } from 'node:fs';
import pg from 'pg';

const url = process.env.DATABASE_URL_PLATFORM_MIGRATE;
if (!url) {
  console.error('DATABASE_URL_PLATFORM_MIGRATE is required');
  process.exit(1);
}
const role = process.env.PLATFORM_RUNTIME_ROLE || 'clinic_api';
const client = new pg.Client({ connectionString: url });
try {
  await client.connect();
  await client.query("SELECT set_config('app.runtime_role', $1, false)", [role]);
  await client.query(readFileSync('prisma/platform/security/runtime-grants.sql', 'utf8'));
  console.log(`Runtime privileges applied to role "${role}"`);
} catch (err) {
  console.error(`Applying runtime privileges failed: ${err.code ?? ''} ${err.message}`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => undefined);
}
