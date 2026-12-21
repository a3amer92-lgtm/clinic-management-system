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
- Production refuses to start unless `SESSION_SECRET` and `TENANT_DB_ENCRYPTION_KEY` (>= 32 chars) are set; Swagger is off in production unless `SWAGGER_ENABLED=true`.
- Docker Compose uses the **root** `.env` (copy `../.env.example`), not `backend/.env`; `backend/.env.example` is for running the backend directly with Node.

## Platform database (Phase 3)

Requires PostgreSQL 16 (and Redis from Phase 5). Local setup:

```bash
export DATABASE_URL_PLATFORM=postgresql://clinic_platform:<password>@127.0.0.1:5432/clinic_platform
npm run prisma:generate        # generates src/generated/platform (git-ignored)
psql "$DATABASE_URL_PLATFORM" -1 -f prisma/platform/migrations/20261221000000_init/migration.sql   # or: npx prisma migrate deploy --config prisma.platform.config.ts
npm run build
PLATFORM_ADMIN_EMAIL=you@example.com PLATFORM_ADMIN_PASSWORD='<12+ chars>' npm run platform:seed
npm run test:db                # needs PostgreSQL; creates and drops throwaway databases
```

- The initial migration SQL was **hand-authored from schema.prisma** because the Prisma schema engine binary cannot be downloaded in the authoring sandbox. Before relying on `prisma migrate deploy` or `migrate dev`, run on a networked machine: `npx prisma migrate diff --from-migrations prisma/platform/migrations --to-schema prisma/platform/schema.prisma --exit-code` and fix any drift it reports.
- `prisma generate`/`validate` print a failed engine download when offline; setting `PRISMA_SCHEMA_ENGINE_BINARY` to any executable path skips that for these two commands only (migrations still need the real binary).
- Platform admin endpoints live under `/platform/*` (cookie `psid`, httpOnly, SameSite=Strict); tenant data never goes through them.
