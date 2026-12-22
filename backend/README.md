# Clinic SaaS backend

NestJS 12 (ESM-only) · TypeScript 6.0.2 · Node >= 22. Phase 2 = foundation (config, logging, validation, errors, Swagger, health). Phase 3 = central platform database (Prisma 7.10.1 + PostgreSQL), platform-admin API.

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
- Versions are pinned exactly in `package.json`. Prisma is intentionally not installed yet: its npm `latest` tag pointed to a release candidate on 2026-12-21; Phase 3 pins the newest stable line after verification.
- Production refuses to start unless `SESSION_SECRET` (>= 32 chars) and `TENANT_DB_ENCRYPTION_KEY` (base64 of 32 bytes) are set; Swagger is off in production unless `SWAGGER_ENABLED=true`.
- Docker Compose uses the **root** `.env` (copy `../.env.example`), not `backend/.env`; `backend/.env.example` is for running the backend directly with Node.

## Platform database (Phase 3)

Requires PostgreSQL 16 and Redis. Local setup:

```bash
export DATABASE_URL_PLATFORM=postgresql://clinic_platform:<password>@127.0.0.1:5432/clinic_platform
npm run prisma:generate        # generates src/generated/platform (git-ignored)
psql "$DATABASE_URL_PLATFORM" -1 -f prisma/platform/migrations/20261221000000_init/migration.sql
psql "$DATABASE_URL_PLATFORM" -1 -f prisma/platform/migrations/20261222000000_tenant_provisioning/migration.sql   # or, for both on an empty database: npx prisma migrate deploy --config prisma.platform.config.ts
npm run build
PLATFORM_ADMIN_EMAIL=you@example.com PLATFORM_ADMIN_PASSWORD='<12+ chars>' npm run platform:seed
npm run test:db                # needs PostgreSQL; creates and drops throwaway databases
```

- The initial migration SQL was **hand-authored from schema.prisma** because the Prisma schema engine binary cannot be downloaded in the authoring sandbox. Before relying on `prisma migrate deploy` or `migrate dev`, run on a networked machine: `npx prisma migrate diff --from-migrations prisma/platform/migrations --to-schema prisma/platform/schema.prisma --exit-code` and fix any drift it reports.
- `prisma generate`/`validate` print a failed engine download when offline; setting `PRISMA_SCHEMA_ENGINE_BINARY` to any executable path skips that for these two commands only (migrations still need the real binary).
- Platform admin endpoints live under `/platform/*` (cookie `psid`, httpOnly, SameSite=Strict); tenant data never goes through them.

## Tenant database (Phase 4)

```bash
export DATABASE_URL_TENANT=postgresql://x:y@127.0.0.1:5432/z   # only needed so prisma CLI can load the config offline
npm run prisma:generate        # platform + tenant clients
npm run test:db                # real PostgreSQL: needs a role with CREATEDB + CREATEROLE (see test/helpers/test-db.ts; override with TEST_DATABASE_ADMIN_URL)
npm run test:engine            # OPEN: prisma migrate deploy/diff — skipped (BLOCKED) unless the real Prisma schema engine can be downloaded
npm run schema:sql:tenant      # prints the generated DDL for prisma/tenant/schema.prisma
```
Design and guarantees: `docs/saas/TENANT_DATABASE_DESIGN.md`. Baseline procedure for databases created with psql: `docs/saas/PRISMA_MIGRATION_BASELINE.md`.

## Tenant provisioning (Phase 5)

Set `TENANT_DB_ADMIN_URL`, `REDIS_URL` and `TENANT_DB_ENCRYPTION_KEY` (`openssl rand -base64 32`), then `npm run build && npm start`.
Register through `POST /platform/tenants` with a `registration` object. Operations, recovery and API: `../docs/saas/TENANT_PROVISIONING.md`.
`npm run test:db` needs PostgreSQL and Redis.

### Database roles
Production uses separate roles: the API (`DATABASE_URL_PLATFORM`, data access only) and migrations (`DATABASE_URL_PLATFORM_MIGRATE`, owner). After migrating run `node tools/apply-runtime-grants.mjs`. Manual `psql -f` migrations must run as the migration role. In development a single owner role is allowed. See `../docs/saas/DATABASE_HARDENING.md`.
