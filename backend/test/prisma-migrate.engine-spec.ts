/**
 * OPEN TESTS — require the real Prisma Schema Engine binary (downloaded from binaries.prisma.sh).
 * Where that download is impossible they are reported as SKIPPED with a "BLOCKED" reason; they are never counted as passed.
 * Run with `npm run test:engine`. Do NOT set PRISMA_SCHEMA_ENGINE_BINARY to a dummy file for this suite.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { describe, it, type TestContext } from 'node:test';
import { createEmptyDb, withClient } from './helpers/test-db.js';
import { schemaParityProblems, type RuntimeDataModel } from './helpers/schema-parity.js';

const TARGETS = [
  { name: 'platform', config: 'prisma.platform.config.ts', envVar: 'DATABASE_URL_PLATFORM', schema: 'prisma/platform/schema.prisma', migrations: 'prisma/platform/migrations', client: '../src/generated/platform/client.js', extra: ['subscriptions_one_live_per_tenant', 'tenant_provisioning_jobs_one_open_per_tenant'] },
  { name: 'tenant', config: 'prisma.tenant.config.ts', envVar: 'DATABASE_URL_TENANT', schema: 'prisma/tenant/schema.prisma', migrations: 'prisma/tenant/migrations', client: '../src/generated/tenant/client.js', extra: ['document_counters_key_global_key'] },
] as const;

const BLOCKED = /binaries\.prisma\.sh|ENOTFOUND|getaddrinfo|EAI_AGAIN|ECONNREFUSED.*prisma|schema-engine.*(download|fetch)/i;

function prisma(args: string[], env: Record<string, string>) {
  const e = { ...process.env, DATABASE_URL_PLATFORM_MIGRATE: '', ...env } as Record<string, string | undefined>;
  delete e.PRISMA_SCHEMA_ENGINE_BINARY;
  const r = spawnSync('npx', ['prisma', ...args], { env: e, encoding: 'utf8', timeout: 120_000 });
  return { status: r.status, out: `${r.stdout}\n${r.stderr}` };
}

describe('prisma migrate with the real schema engine (OPEN until the engine is available)', () => {
  for (const t of TARGETS) {
    it(`${t.name}: prisma migrate deploy on a NEW empty PostgreSQL database`, async (ctx: TestContext) => {
      const db = await createEmptyDb(`clinic_engine_${t.name}`);
      try {
        const r = prisma(['migrate', 'deploy', '--config', t.config], { [t.envVar]: db.url });
        if (r.status !== 0 && BLOCKED.test(r.out)) return ctx.skip(`BLOCKED: Prisma schema engine cannot be downloaded in this environment (${t.name} migrate deploy NOT verified)`);
        assert.equal(r.status, 0, r.out);
        const rows = await withClient(db.url, (c) => c.query('select migration_name, finished_at, rolled_back_at from _prisma_migrations order by migration_name'));
        assert.ok(rows.rows.length >= 1);
        for (const row of rows.rows) { assert.ok(row.finished_at); assert.equal(row.rolled_back_at, null); }
        const mod = (await import(t.client)) as { PrismaClient: new (o: unknown) => { _runtimeDataModel: RuntimeDataModel } };
        const client = new mod.PrismaClient({ adapter: { provider: 'postgres', adapterName: 'noop' } });
        const problems = await schemaParityProblems({ schemaPath: t.schema, runtimeModel: client._runtimeDataModel, url: db.url, ignoreTables: ['_prisma_migrations'], allowedExtraIndexes: [...t.extra] });
        assert.deepEqual(problems, []);
        const again = prisma(['migrate', 'deploy', '--config', t.config], { [t.envVar]: db.url });
        assert.equal(again.status, 0, again.out); // second deploy is a no-op
      } finally { await db.drop(); }
    });

    it(`${t.name}: prisma migrate diff (migrations -> schema.prisma) reports no drift`, async (ctx: TestContext) => {
      const shadow = await createEmptyDb(`clinic_shadow_${t.name}`);
      const target = await createEmptyDb(`clinic_diff_${t.name}`);
      try {
        const r = prisma(['migrate', 'diff', '--from-migrations', t.migrations, '--to-schema', t.schema, '--exit-code', '--config', t.config], { [t.envVar]: target.url, SHADOW_DATABASE_URL: shadow.url });
        if (r.status !== 0 && BLOCKED.test(r.out)) return ctx.skip(`BLOCKED: Prisma schema engine cannot be downloaded in this environment (${t.name} migrate diff NOT verified)`);
        assert.equal(r.status, 0, `migrate diff exit ${r.status} (2 = drift)\n${r.out}`);
      } finally { await shadow.drop(); await target.drop(); }
    });
  }
});
