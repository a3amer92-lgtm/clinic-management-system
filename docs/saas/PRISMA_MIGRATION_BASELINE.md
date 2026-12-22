# PRISMA_MIGRATION_BASELINE.md — how to adopt Prisma Migrate for databases created with `psql`

**Status of every command below: Not Verified.** The Prisma schema engine binary cannot be downloaded in the authoring sandbox (`binaries.prisma.sh` unreachable). The open tests in `backend/test/prisma-migrate.engine-spec.ts` (`npm run test:engine`) run these steps against fresh databases and are reported as SKIPPED/BLOCKED until the engine is available. Flag spelling must be checked against the installed Prisma version (7.10.1) on first use.

## Current state (verified)
- **Platform database**: migration `20261221000000_init` was applied with `psql -1`. Read-only check on the development database: `to_regclass('public._prisma_migrations')` is `NULL`, i.e. **Prisma has no migration history** there; 16 tables exist. A test asserts this state for any psql-applied database.
- **Tenant databases**: migrations are applied by `TenantMigrator` and recorded in `tenant_meta.migrations`, not in `_prisma_migrations`.

## Phase 5 migration (`20261222000000_tenant_provisioning`)
Additive. On a database that was built with psql, apply only the new file, once, after a backup:
```bash
psql "$DATABASE_URL_PLATFORM" -v ON_ERROR_STOP=1 -1 -f prisma/platform/migrations/20261222000000_tenant_provisioning/migration.sql
```
Then, when baselining (section B), run `migrate resolve --applied` for **both** `20261221000000_init` and `20261222000000_tenant_provisioning`.
Tested on a populated copy of the Phase 4 schema (not on the original development database, which is not part of the repository). Its `tenants_live_requires_provisioned_chk` is `NOT VALID`: new writes are checked, old rows are not.

## Which role
Run every Prisma command here with `DATABASE_URL_PLATFORM_MIGRATE` set to the migration role, then `node tools/apply-runtime-grants.mjs` (`DATABASE_HARDENING.md`).

## Rules
1. **Never run `prisma migrate deploy` on a database that already contains the tables** without baselining first (it would try to `CREATE TABLE` again and record a failed migration).
2. **Never re-apply** a migration to a populated database. No destructive command is part of this procedure.
3. Baseline only after the database is proven to match the migration files.

## A. Fresh, empty database → use `migrate deploy`
```bash
export DATABASE_URL_PLATFORM=postgresql://…/new_empty_db
npx prisma migrate deploy --config prisma.platform.config.ts
npx prisma migrate status  --config prisma.platform.config.ts
```
Expected: `_prisma_migrations` has a row per migration with `finished_at` set.

## B. Existing database created with psql → verify, then baseline
```bash
pg_dump --format=custom --file=backup-before-baseline.dump "$DATABASE_URL_PLATFORM"      # safety copy

# 1. Prove the live database equals what the migration files produce (needs a shadow database; exit code 0 = identical)
SHADOW_DATABASE_URL=postgresql://…/empty_shadow_db \
npx prisma migrate diff --from-migrations prisma/platform/migrations --to-config-datasource --exit-code --config prisma.platform.config.ts

# 2. Prove the migration files equal schema.prisma
SHADOW_DATABASE_URL=postgresql://…/empty_shadow_db \
npx prisma migrate diff --from-migrations prisma/platform/migrations --to-schema prisma/platform/schema.prisma --exit-code --config prisma.platform.config.ts

# 3. Only if both exit 0: record the migration as applied WITHOUT running it
npx prisma migrate resolve --applied 20261221000000_init --config prisma.platform.config.ts

# 4. Confirm
npx prisma migrate status --config prisma.platform.config.ts
```
Expected differences the diff may report and that must be reviewed by a human: partial unique indexes, CHECK constraints, triggers and functions are not modelled by `schema.prisma`; Prisma may propose to drop them. **Never apply a generated "fix" that drops them.**

## C. Tenant databases
Two options, decision deferred to Phase 5/14:
1. Keep `TenantMigrator` (current). Fleet tooling iterates tenants.
2. Move to Prisma Migrate per tenant: for every existing tenant run steps B1–B4 with `DATABASE_URL_TENANT` set to that tenant's owner URL and `--config prisma.tenant.config.ts`, then retire `tenant_meta.migrations`. Never mix both mechanisms on one database.
