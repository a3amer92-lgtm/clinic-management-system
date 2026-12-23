# Clinic SaaS backend

NestJS 12 (ESM-only) · TypeScript 6.0.2 · Node >= 22. Phase 2 = foundation (config, logging, validation, errors, Swagger, health). Phase 3 = central platform database (Prisma 7.10.1 + PostgreSQL), platform-admin API. Phase 4 = tenant database. Phase 5 = tenant provisioning (status: `../docs/saas/IMPLEMENTATION_PROGRESS.md`).

**Status (2026-12-23):** Phase 5 implementation and isolated verification are complete. Phase 6 is Pending / Not Started; Q1 (permission matrix) is a decision needed before Phase 8. This is **not** production readiness: the owner's existing database has not been accessed, modified or hardened. Before production, back up and rehearse restore, upgrade and harden that database (`../docs/saas/DATABASE_HARDENING.md`) and complete the security prerequisites listed in the progress document.

```bash
cp .env.example .env     # local only
npm ci
npm run build && npm start          # http://localhost:3000/health , /docs (non-production)
npm test                            # unit tests (node:test, compiled with tsc)
npm run test:e2e                    # boots the real app pipeline with supertest
npm run typecheck
```

Notes
- Nest 12 packages are ESM-only, so the backend is `"type": "module"` with `.js` suffixes on relative imports. Tests are compiled by `tsc` (`dist-test/`) and run with `node --test` because esbuild-style transpilers do not emit the decorator metadata Nest's DI needs.
- Versions are pinned exactly in `package.json`. Prisma is pinned to 7.10.1 (on 2026-12-21 the npm `latest` tag pointed to a release candidate).
- Production refuses to start unless `SESSION_SECRET` (>= 32 chars) and `TENANT_DB_ENCRYPTION_KEY` (base64 of 32 bytes) are set; Swagger is off in production unless `SWAGGER_ENABLED=true`.
- Docker Compose uses the **root** `.env` (copy `../.env.example`), not `backend/.env`; `backend/.env.example` is for running the backend directly with Node.

## Platform database (Phase 3)

Requires PostgreSQL 16; provisioning and `test:db` also need Redis.

**New, empty development database.** Use one owner role for both purposes (development only):

```bash
export DATABASE_URL_PLATFORM=postgresql://clinic_platform:<password>@127.0.0.1:5432/clinic_platform
npm run prisma:generate        # generates src/generated/* (git-ignored)
npx prisma migrate deploy --config prisma.platform.config.ts
npm run build
PLATFORM_ADMIN_EMAIL=you@example.com PLATFORM_ADMIN_PASSWORD='<12+ chars>' npm run platform:seed
npm run test:db                # throwaway databases; uses TEST_DATABASE_ADMIN_URL, not the URL above
```

`migrate deploy` uses `DATABASE_URL_PLATFORM_MIGRATE` when it is set, **in preference to** `DATABASE_URL_PLATFORM`: check your shell before running it.

Without the Prisma schema engine, apply each migration once, in order, with `psql "$URL" -v ON_ERROR_STOP=1 -1 -f prisma/platform/migrations/<name>/migration.sql` (`20261221000000_init`, then `20261222000000_tenant_provisioning`). Such a database has no Prisma history.

**Database that already has tables:** run nothing yet. Back up, then pick the method in `../docs/saas/PRISMA_MIGRATION_BASELINE.md` (*Which method applies*).

- The initial migration SQL was written from `schema.prisma` by a script plus hand-authored constraints. On 2026-12-23 deploy and drift checks passed on disposable databases, including with the officially downloaded Prisma engine (4 passed, 0 failed, 0 skipped).
- `prisma generate`/`validate` print a failed engine download when offline; setting `PRISMA_SCHEMA_ENGINE_BINARY` to any executable path skips that for these two commands only (migrations need a real engine).
- Platform admin endpoints live under `/platform/*` (cookie `psid`, httpOnly, SameSite=Strict); tenant data never goes through them.

## Tenant database (Phase 4)

```bash
export DATABASE_URL_TENANT=postgresql://<owner>@<host>/<tenant_db>   # only for Prisma CLI commands that connect; not needed to generate
npm run prisma:generate        # platform + tenant clients
npm run test:db                # real PostgreSQL: needs a role with CREATEDB + CREATEROLE (see test/helpers/test-db.ts; override with TEST_DATABASE_ADMIN_URL)
npm run test:engine            # prisma migrate deploy/diff; needs a real schema engine (skipped as BLOCKED if it cannot be downloaded)
npm run schema:sql:tenant      # prints the generated DDL for prisma/tenant/schema.prisma
```
Design and guarantees: `../docs/saas/TENANT_DATABASE_DESIGN.md`. Baseline procedure for databases created with psql: `../docs/saas/PRISMA_MIGRATION_BASELINE.md`.

## Tenant provisioning (Phase 5)

Set `TENANT_DB_ADMIN_URL`, `REDIS_URL` and `TENANT_DB_ENCRYPTION_KEY` (`openssl rand -base64 32`), then `npm run build && npm start`.
Register through `POST /platform/tenants` with a `registration` object. Operations, recovery and API: `../docs/saas/TENANT_PROVISIONING.md`.
`npm run test:db` needs PostgreSQL and Redis.

### Database roles
Production uses separate roles: the API (`DATABASE_URL_PLATFORM`, data access only) and migrations (`DATABASE_URL_PLATFORM_MIGRATE`, owner). After migrating run `node tools/apply-runtime-grants.mjs`. Manual `psql -f` migrations must run as the migration role. In development a single owner role is allowed. See `../docs/saas/DATABASE_HARDENING.md`.
