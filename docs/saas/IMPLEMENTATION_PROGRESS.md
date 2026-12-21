# IMPLEMENTATION_PROGRESS.md

Status values: **Pending · In Progress · Completed · Blocked · Not Verified**. A phase is Completed only after the gate in `IMPLEMENTATION_PLAN.md`. Last updated: 2026-12-21.

| Phase | Status |
|---|---|
| 1 Repository audit | **Completed** (documentation phase; see evidence below) |
| 2 Backend foundation | **Completed** with one item **Not Verified**: Docker image build and `docker compose up` (no Docker in the sandbox) |
| 3 Central platform database | **Completed** with two items **Blocked / Not Verified**: `prisma migrate deploy|dev` and the schema-vs-migrations drift check (Prisma schema-engine binary cannot be downloaded in the sandbox) |
| 4 Tenant database | Pending |
| 5 Tenant provisioning | Pending |
| 6 Tenant connection manager | Pending |
| 7 Authentication | Pending |
| 8 Authorization & branches | Pending (needs owner answer Q1) |
| 9 Subscriptions | Pending |
| 10 First complete integration | Pending |
| 11 Reception & patients | Pending |
| 12 HR & payroll | Pending |
| 13 Remaining modules | Pending (needs requirements Q5) |
| 14 Production readiness | Pending |

## Phase 1 — Repository audit: detail

**Description:** inspect the uploaded frontend, document existing logic, map integration points, propose architecture, schema and plan.

**Files created** (all under `docs/saas/`): `PROJECT_AUDIT.md`, `EXISTING_BUSINESS_LOGIC.md`, `FRONTEND_BACKEND_INTEGRATION_MAP.md`, `SYSTEM_ARCHITECTURE.md`, `DATABASE_ARCHITECTURE.md`, `DATABASE_SCHEMA.md`, `IMPLEMENTATION_PLAN.md`, `IMPLEMENTATION_PROGRESS.md`, `NEXT_STEPS.md`.
**Files modified:** none (no existing source file touched).
**Git:** archive had no `.git`; `git init` + baseline commit `fbc415d` ("unmodified upload"), then a docs commit.
**Database migrations:** none (no backend yet).

**Commands executed and actual results**

| Command | Result |
|---|---|
| `unzip` into working copy | 485 archive entries; 386 tracked files |
| `npm ci` | exit 0 |
| `npm run build` | exit 0 (chunk-size warning only) |
| `npm test` | exit 0 — 70 passed / 0 failed |
| `npm run lint` | exit 0 — 0 errors, 67 warnings |
| `npm run typecheck:test` | **exit 2 — 14 TS errors in existing test files (pre-existing, not fixed)** |
| `npm view @nestjs/core`, `npm view prisma dist-tags` | registry reachable; Prisma `latest` is an RC (see plan) |
| `apt-get update`, `apt-get install -s postgresql redis-server` | PostgreSQL 16 resolvable; **simulation only, nothing installed** |

**Remaining issues / not verified**
- Backend stack versions are **not pinned or verified yet** (Phase 2).
- Docker is unavailable in this sandbox; compose files will be written but cannot be executed here.
- The audit is static: the application was built and its unit tests run, but it was **not exercised in a browser**.
- Counts/claims in the docs come from reading the source; payroll/leave formulas were summarised from file headers and the first part of each store — `EXISTING_BUSINESS_LOGIC.md` flags the places where the source must be read in full before porting.
- 14 pre-existing test typing errors; CI runs neither tests nor lint; CI Node 20 vs local Node 22.

## Phase 2 — Backend foundation: detail (2026-12-21)

**Description:** `backend/` NestJS app: validated env config, pino logging with redaction and request ids, global validation (whitelist + forbid unknown), uniform exception filter with credential scrubbing, helmet/CORS allow-list/cookie parser, global throttler, Swagger (`/docs`, off in production by default), `/health`, Dockerfile, `docker-compose.yml`, `.env.example`.

**Files created:** `backend/` (`package.json`, `package-lock.json`, `tsconfig*.json`, `src/main.ts`, `src/app.module.ts`, `src/setup-app.ts`, `src/core/{config,http,health,logging}/*`, `test/app.e2e-spec.ts`, `Dockerfile`, `.dockerignore`, `.gitignore`, `.env.example`, `README.md`), `docker-compose.yml`. Existing frontend files modified: **none**.
**Migrations:** none (no database yet).

**Decisions made during the phase**
- Pinned (exact): @nestjs/* 12.7.3 (config 12.1.1, swagger 12.1.3), throttler 6.8.0, nestjs-pino 5.3.2, pino 10.4.0, helmet 9.0.0, class-validator 0.15.1, TypeScript 6.0.2 (same as frontend), @types/node 22. TypeScript 7.x exists on npm but was not adopted (matches the frontend, avoids an unverified major).
- **Nest 12 is ESM-only** → backend is ESM; jest/ts-jest and tsx were removed (esbuild-style transforms don't emit decorator metadata) in favour of `tsc` + `node --test`.

**Commands executed and actual results**
| Command | Result |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm run build` | exit 0 |
| `npm test` (unit) | **10 passed, 0 failed** (env validation, exception filter, secret scrubbing) |
| `npm run test:e2e` | **5 passed, 0 failed** (health + security headers + request id, Swagger, body whitelist/forbid, no error-detail leakage, CORS allow-list) |
| `node dist/main.js` (dev) | `/health` 200, `/docs` 200 |
| `NODE_ENV=production node dist/main.js` without secrets | exits 1, message lists variable names only |
| production with 32-char secrets | `/health` 200, `/docs` 404 |
| `npm audit --omit=dev` | 0 vulnerabilities |
| root `npm run build` / `npm test` | exit 0 / 70 passed (frontend unaffected) |
| `docker-compose.yml` | YAML parses; **not executed** |

**Bug found by the tests and fixed in-phase:** the unexpected-error log line contained a connection string with credentials; `scrubSecrets` now sanitises message and stack before logging (covered by unit tests).

**Not verified / remaining:** Docker build and compose run; throttler behaviour under load (only wired globally); no database/Redis connectivity yet (Phases 3 and 5); security review limited to the HTTP surface that exists.

## Extra task — root `.env.example` for Docker Compose (2026-12-21)

**Scope:** configuration and documentation only. No Backend logic, Frontend, schema, package versions, Prisma or Phase 3 work.
**Files created:** `.env.example` (project root). **Modified:** `.gitignore` (now ignores `.env`, `.env.*`, keeps `!.env.example`; previously the root `.gitignore` did **not** ignore `.env`), `README.md` (Compose run section, Arabic), `backend/README.md` (note that Compose reads the root `.env`). No existing `.env` was present or touched.

**Variables in the root file and why**
| Variable | Needed by | Required |
|---|---|---|
| `POSTGRES_PASSWORD` | `docker-compose.yml` (postgres service and the backend's `DATABASE_URL_PLATFORM`) | yes (`:?`) |
| `SESSION_SECRET` | compose → backend `EnvVars` (>= 32 chars when `NODE_ENV=production`, which compose sets) | yes (`:?`) |
| `TENANT_DB_ENCRYPTION_KEY` | same as above | yes (`:?`) |
| `CORS_ORIGINS` | compose → backend `EnvVars` | no (default `http://localhost:5173`) |
Not added because compose does not read or forward them: `LOG_LEVEL`, `SWAGGER_ENABLED`, `PORT`, `NODE_ENV`, `REDIS_URL`, `DATABASE_URL_PLATFORM` (the last four are set inside `docker-compose.yml`).

**Checks executed and actual results**
| Check | Result |
|---|---|
| `.env` absent before the task | confirmed, nothing overwritten |
| Static name consistency script (example vs compose vs backend `EnvVars`) | passed: no compose variable missing from the example, no unused example key, the 3 required names exist in the backend validator |
| Real `validateEnv` (built `dist`) on the example's placeholder values with `NODE_ENV=production` | accepted (lengths 33 and 35) |
| `git check-ignore`: `.env`, `.env.local`, `backend/.env` ignored; `.env.example` not ignored (exit 1) and visible to `git add` | passed |
| `git status` after the task | only the 4 files above; no change under `src/`, `backend/src/`, `backend/package*.json` |
| **`docker compose config`** | **Blocked — Docker is not available in this sandbox. Not run; the file has not been validated by Compose and no container has been started.** |

**Findings to be aware of**
- Placeholder values pass the backend's length check, so someone who copies the example without editing it can start a production-mode stack with weak, public secrets. Backend validation was deliberately not changed (out of scope); a follow-up could reject values starting with `replace_with_`.
- `TENANT_DB_ENCRYPTION_KEY` is validated for length only; its format will be fixed in Phase 6.

## Phase 3 — Central platform database (2026-12-21)

**Description:** Prisma platform schema (16 tables), initial migration applied to a real PostgreSQL 16, single platform Prisma client service, readiness probe, platform-admin API (login/logout/me, plans, tenants, audit log), seed CLI, DB-backed tests.

**Files created/modified (all under `backend/` plus docs):** `prisma/platform/schema.prisma`, `prisma/platform/migrations/20261221000000_init/{migration.sql,…}` + `migration_lock.toml`, `prisma.platform.config.ts`, `src/platform/**` (prisma, audit, auth, plans, tenants), `src/cli/platform-seed.ts`, `src/core/health/health.controller.ts` (+`/health/ready`), `src/core/http/all-exceptions.filter.ts` (Prisma P2002/P2003/P2025 → 409/409/404), `src/core/config/env.validation.ts` (`DATABASE_URL_PLATFORM` now required in production), `test/schema.db-spec.ts`, `test/platform.db-spec.ts`, `test/helpers/*`, `Dockerfile` (generate step, ships migrations), `.gitignore` (generated client ignored), READMEs. Frontend files modified: **none**.
**Migration created:** `20261221000000_init` — applied with `psql -1` to the dev database (`clinic_platform`) and to a fresh throwaway database by every DB test run.

**Decisions**
- Prisma pinned to **7.10.1** (newest stable; npm `latest` was `8.0.0-rc.45`) with `@prisma/adapter-pg` 7.10.1 and `pg`; `@node-rs/argon2` for Argon2id.
- Added table `platform_sessions` (opaque token, only its SHA-256 stored) — not in the original list, needed for the platform admin login.
- Audit foreign keys are `RESTRICT` (not `SET NULL`) so append-only audit rows are never rewritten.
- Platform sessions use an httpOnly, SameSite=Strict cookie scoped to `/platform`; full CSRF token scheme arrives with tenant auth (Phase 7).
- A tenant cannot be activated through the admin API unless it is `suspended` and has `provisioned_at` set, i.e. only the provisioning workflow can make a tenant active first.

**Commands executed and actual results**
| Command | Result |
|---|---|
| `apt-get install postgresql redis-server`; start; `SELECT version()` | PostgreSQL 16.16 running, Redis answers PONG |
| `npm view` / install of Prisma 7.10.1 | success |
| `prisma validate`, `prisma format`, `prisma generate` (with `PRISMA_SCHEMA_ENGINE_BINARY` pointed at a dummy executable) | all succeeded |
| Apply migration SQL with `psql -1` | success: 16 tables, 16 foreign keys, 2 triggers |
| `npm run typecheck`, clean `npm run build` | exit 0 |
| `npm test` | 10 passed, 0 failed |
| `npm run test:e2e` | 5 passed, 0 failed |
| `npm run test:db` | **26 passed, 0 failed** (8 schema/constraint tests incl. Prisma-model drift check; 18 API tests incl. login, lockout, 429 throttle, permissions, plans, tenants, audit, logout/expiry, readiness up/503) |
| Real server + curl against dev DB | readiness ok, unauthenticated 401, login → cookie (HttpOnly), `/me`, tenant created in `provisioning`, audit rows written, no secret in server log |
| `NODE_ENV=production` without `DATABASE_URL_PLATFORM` | refuses to start (names the variable only) |
| `npm audit --omit=dev` | **3 high** — see risks |

**Bugs found by tests and fixed:** append-only trigger used SQLSTATE `restrict_violation`, which Prisma reports as a misleading "foreign key" error → now a plain exception with a clear message (migration edited before any release and re-applied).

**Blocked / Not Verified**
- `prisma migrate deploy` / `migrate dev` / `migrate diff`: the schema engine binary is downloaded from `binaries.prisma.sh`, which the sandbox network blocks. The migration SQL was therefore **generated from schema.prisma by a script and extended by hand** (CHECKs, partial unique indexes, triggers). The model-drift test proves every Prisma model/column exists in the migrated DB, but **index/constraint naming parity and drift were not verified by Prisma itself**. Required follow-up on a networked machine: `npx prisma migrate diff --from-migrations prisma/platform/migrations --to-schema prisma/platform/schema.prisma --exit-code`, then `migrate deploy` on an empty database.
- Redis was started but is not used yet (Phase 5). Docker image build and compose run: still not verified.

**Known risks**
- `npm audit`: 3 high findings, all one chain — `effect` (ReDoS in `Schema.TemplateLiteral`) pulled in by `@prisma/config` ← `prisma` ← `@prisma/client`. It lives in Prisma's CLI/config tooling, not in request handling. npm's suggested fix downgrades Prisma to 6.12 (breaking); no stable 7.x fix existed on 2026-12-21. Re-check on each Prisma bump.
- Partial unique indexes and triggers are outside what Prisma models; future `migrate dev` runs must not drop them (review generated SQL).
- Platform seed password comes from an env var; use a shell that does not record history.

