# NEXT_STEPS.md

**Current phase:** 3 complete → start **Phase 4 — Tenant database**.
**Before continuing:** `git status`, then in `backend/`: start PostgreSQL/Redis if the sandbox was reset (`pg_ctlcluster 16 main start`, `redis-server --daemonize yes`; role `clinic_platform` / db `clinic_platform`), `export DATABASE_URL_PLATFORM=...`, `PRISMA_SCHEMA_ENGINE_BINARY=/tmp/fake-schema-engine` (any executable; only for generate/validate offline), `npm ci && npm run prisma:generate && npm run build && npm test && npm run test:e2e && npm run test:db`. Do not trust earlier results.

## Phase 4 tasks
1. `backend/prisma/tenant/schema.prisma` + `prisma.tenant.config.ts`; generator output `src/generated/tenant`. Start with B1 identity/organisation/settings/counters (branches, users, user_branch_access, roles, permissions, role_permissions, user_roles, sessions, password_reset_tokens, audit_logs, settings, document_counters) from `DATABASE_SCHEMA.md` §B1; HR/reception tables are added by their own phases via new migrations.
2. Tenant migration strategy: ordered SQL migration folders applied by a `TenantMigrator` service (plain SQL runner with a `_tenant_migrations` table + checksum, usable both at provisioning and for a fleet migrator), because the Prisma schema engine is unavailable offline; keep the layout compatible with `prisma migrate deploy` for networked environments.
3. `TenantDatabaseAdminService`: create/drop a PostgreSQL database and a dedicated role per tenant using the platform provisioning role; name generation; no credentials in logs.
4. Tests: create two tenant databases, apply migrations, prove independence (write in A not visible in B), idempotent re-run, constraints (unique usernames, branch access, append-only audit).
5. Gate and update `IMPLEMENTATION_PROGRESS.md`. **Do not start Phase 5 (provisioning workflow) in the same step.**

## Open items
- **Needs a networked machine:** run `prisma migrate diff --from-migrations prisma/platform/migrations --to-schema prisma/platform/schema.prisma --exit-code` and `prisma migrate deploy` on an empty DB; run `docker compose config` and `docker compose up --build`, then the seed (`docker compose run --rm -e PLATFORM_ADMIN_EMAIL=... -e PLATFORM_ADMIN_PASSWORD=... backend node dist/cli/platform-seed.js`). All are Not Verified.
- Owner decisions: Q1 permission-action matrix (before Phase 8), Q4 ZK bridge push model, Q5 requirements for inventory/cashier/CRM/lab/operations, Q6 payment gateway, Q-DB1…Q-DB4.
- Optional (needs approval): reject `replace_with_*` placeholder secrets in production.
