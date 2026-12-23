# IMPLEMENTATION_PROGRESS.md

Status values: **Pending · In Progress · Completed · Blocked · Not Verified**. A phase is Completed only after the gate in `IMPLEMENTATION_PLAN.md`. Last updated: 2026-12-23.

| Phase | Status |
|---|---|
| 1 Repository audit | **Completed** (documentation phase) |
| 2 Backend foundation | **Completed**; Docker image build and `docker compose up` **Not Verified** |
| 3 Central platform database | **Completed**; `migrate deploy` and drift check passed on disposable databases with a source-built engine; the official engine test passed migration deploy and migration diff for both the Platform and Tenant schemas (this does not verify every Phase 3 requirement); owner's database **not baselined** |
| 4 Tenant database | **Completed**; `migrate deploy` and `migrate diff` passed on disposable databases with a source-built engine; the official engine test passed migration deploy and migration diff for both the Platform and Tenant schemas (this does not verify every Phase 4 requirement) |
| 5 Tenant provisioning | **Completed**: implementation and isolated verification. Not production-ready; see *Production prerequisites* |
| 6 Tenant connection manager | Pending / Not Started |
| 7 Authentication | Pending |
| 8 Authorization & branches | Pending (needs owner answer Q1) |
| 9 Subscriptions | Pending |
| 10 First complete integration | Pending |
| 11 Reception & patients | Pending |
| 12 HR & payroll | Pending |
| 13 Remaining modules | Pending (needs requirements Q5) |
| 14 Production readiness | Pending |

## Latest authoritative results (2026-12-23)
These supersede earlier counts and Blocked or Not Verified entries about Docker and the Prisma engine in the dated sections below, which are kept as history. The Phase 5 Compose run does not change Phase 2's Docker status.

| Check | Result |
|---|---|
| `prisma:validate`, `prisma:generate`, `typecheck`, `build` | exit 0 |
| `npm test` / `test:e2e` | 20 passed / 5 passed |
| Complete database suite (rebuilt current test image) | 112 tests: **111 passed, 0 failed, 1 skipped** (superuser URL not initially supplied) |
| Provisioning database test file, all required variables set | 44 tests: **44 passed, 0 failed, 0 cancelled, 0 skipped**, including superuser rejection |
| Prisma engine suite, official downloaded engine | 4 tests: **4 passed, 0 failed, 0 skipped** |
| Official engine download | **Verified** |
| `docker compose config` | exit 0 |
| Init script against local PostgreSQL | exit 0 |
| Isolated Docker Compose (`clinic-phase5-verify`) | **Passed**: PostgreSQL, Redis and backend healthy; migrations successful; role separation and `CONNECT` restrictions verified; a tenant was provisioned through `activated` |
| Owner's database | **Not accessed, modified or hardened**; baseline and drift check not run |

The test counts overlap (the provisioning tests are also in the database suite): do not add them together as unique tests.

Earlier database totals were 103 (first Phase 5 delivery) and 108 (compliance audit); 58 was Phase 4.

**Migration checks, scope:** run only on disposable local PostgreSQL databases: deploy to empty databases and migrations-vs-`schema.prisma` diff (platform and tenant), and the baseline steps on a psql-built platform database. No migration, baseline or comparison has been run on the owner's database.

## Phase gates and owner decisions (review of 2026-12-23)
- The completion gate in `IMPLEMENTATION_PLAN.md` (build, tests, Prisma validate, migrations applied, TypeScript, integration, security review, docs) and Phase 5's key verification have evidence; "migrations applied" means to disposable databases.
- The Docker Compose runtime and downloaded-engine requirements from the blocker-closure instructions are now met. Existing-database hardening is a production prerequisite, not part of Phase 5 implementation or its isolated verification.
- **Q1** (permission matrix, further default roles) belongs to Phase 8. It does not block Phase 5; Phase 5 seeds the administrator role only.
- The "approval document" mentioned on 2026-12-22 was never received. No requirement for it is established in the plan or the continuation prompt, so it is not a gate. The original master prompt is not in the repository and was not re-checked.

## Production prerequisites (owner)
Isolated verification is **not** production readiness. Still required:
- **Backup and restore:** back up the existing database, tenant databases, global roles and encryption key, and rehearse the restore. These procedures have not been fully rehearsed.
- **Existing database:** upgrade, baseline, split the roles and harden it, then verify and record the output (`DATABASE_HARDENING.md`, `PRISMA_MIGRATION_BASELINE.md`). It has not been accessed, modified or hardened.
- **Security:** keep a separate backup of `TENANT_DB_ENCRYPTION_KEY`, use a secret store instead of environment-variable passwords, configure TLS between services, add a re-encryption command for key rotation (Phase 14) and re-check the `npm audit` findings.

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

*Update 2026-12-23: `migrate deploy` and `migrate diff`, listed as Blocked below, have since passed with a source-built engine; later, the official engine test passed migration deploy and migration diff for both the Platform and Tenant schemas. This does not verify every Phase 3 requirement.*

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
- `prisma migrate deploy` / `migrate dev` / `migrate diff`: the schema engine binary is downloaded from `binaries.prisma.sh`, which the sandbox network blocks. The migration SQL was therefore **generated from schema.prisma by a script and extended by hand** (CHECKs, partial unique indexes, triggers). (Correction made in Phase 4: the original "model count()" test only proved each model is queryable. It is now named a smoke test, and a real parity checker was added — see Phase 4. Neither is `prisma migrate diff`; **drift verification by Prisma itself remains Not Verified**.) Required follow-up on a networked machine: `npx prisma migrate diff --from-migrations prisma/platform/migrations --to-schema prisma/platform/schema.prisma --exit-code`, then `migrate deploy` on an empty database.
- Redis was started but is not used yet (Phase 5). Docker image build and compose run: still not verified.

**Known risks**
- `npm audit`: 3 high findings, all one chain — `effect` (ReDoS in `Schema.TemplateLiteral`) pulled in by `@prisma/config` ← `prisma` ← `@prisma/client`. It lives in Prisma's CLI/config tooling, not in request handling. npm's suggested fix downgrades Prisma to 6.12 (breaking); no stable 7.x fix existed on 2026-12-21. Re-check on each Prisma bump.
- Partial unique indexes and triggers are outside what Prisma models; future `migrate dev` runs must not drop them (review generated SQL).
- Platform seed password comes from an env var; use a shell that does not record history.

## Phase 3 follow-ups handled at the start of Phase 4 (2026-12-21)
1. **Schema parity**: `schema.db-spec.ts` test 2 renamed *smoke* (it never proved parity). Added `test/helpers/schema-parity.ts`, which compares a live database with `schema.prisma`: table/column names against **Prisma's own runtime data model** (from the generated client), and types, nullability, defaults, primary/unique/plain indexes (names + columns), foreign keys (columns, targets, ON DELETE/UPDATE) and enum values against a text parser (stand-in, not Prisma's engine). It has a self-test proving it detects a dropped column, a changed type and a missing index. Result on the platform database: **no differences**. `prisma migrate diff` = **Not Verified** (open test `prisma-migrate.engine-spec.ts`).
2. **`_prisma_migrations`**: read-only check on the dev database — table **absent** (`to_regclass` NULL; 16 tables present). Therefore the migration is not in Prisma's history. Procedure documented in `PRISMA_MIGRATION_BASELINE.md` (verify with `migrate diff`, then `migrate resolve --applied`; never re-apply on a populated database). No change was made to the existing database. A test asserts the state.
3. **`migrate deploy` on a fresh database** kept as an independent open test (`npm run test:engine`): 4 tests, **0 passed, 4 skipped — BLOCKED** (platform/tenant × deploy/diff). They fail loudly if the engine IS available and the result is wrong.

## Phase 4 — Tenant database (2026-12-21)

*Update 2026-12-23: `test:engine` passed 4/4 with a source-built engine; later, the official engine test passed migration deploy and migration diff for both the Platform and Tenant schemas. This does not verify every Phase 4 requirement.*

**Description:** independent tenant Prisma schema (B1), one PostgreSQL database per organisation with separate owner/app roles, ordered re-runnable tenant migrations, database administration primitives, DB-enforced branch-access rule and safe numbering. Design: `TENANT_DATABASE_DESIGN.md`.

**Files created:** `backend/prisma/tenant/schema.prisma`, `prisma/tenant/migrations/20261221120000_b1_identity_org_settings/migration.sql` + `migration_lock.toml`, `prisma.tenant.config.ts`, `src/tenant-database/{tenant-migrator.ts,tenant-database-admin.service.ts,tenant-database.module.ts}`, `src/core/text/normalize.ts` (+spec), `tools/{prisma-schema-parser.ts,schema-to-sql.ts}`, `test/helpers/{schema-parity.ts,tenant-env.ts}` (+`createEmptyDb` in `test-db.ts`), `test/{tenant-database,tenant-constraints}.db-spec.ts`, `test/prisma-migrate.engine-spec.ts`, docs `TENANT_DATABASE_DESIGN.md`, `PRISMA_MIGRATION_BASELINE.md`.
**Modified:** `package.json` scripts (`prisma:generate/validate` now cover both schemas, `test:engine`, `schema:sql:*`), `tsconfig*.json` (include `tools/`), `Dockerfile` (tenant config), `src/core/config/env.validation.ts` (+optional `TENANT_DB_ADMIN_URL`), `.env.example`, `README.md`, `schema.db-spec.ts`, prisma.platform.config.ts (shadowDatabaseUrl). Frontend modified: **none**. Phase 5 (provisioning, BullMQ) **not started**.
**Migrations created:** tenant `20261221120000_b1_identity_org_settings` (13 tables). Applied by `TenantMigrator` to throwaway tenant databases in every test run. No change to the platform migration or the dev database.

**Commands executed and actual results (clean rebuild from scratch)**
| Command | Result |
|---|---|
| `npm run prisma:validate` (platform + tenant) | both valid (with dummy `PRISMA_SCHEMA_ENGINE_BINARY`; validate/generate do not need the real engine) |
| `npm run prisma:generate` | both clients generated |
| `npm run typecheck`, `npm run build` | exit 0 |
| `npm test` | 13 passed, 0 failed |
| `npm run test:e2e` | 5 passed, 0 failed |
| `npm run test:db` (real PostgreSQL 16) | **58 passed, 0 failed, 0 skipped** = schema 12 + platform API 18 + tenant 28 (isolation/roles 7, migrations 6, administration 3, constraints 8, counters 5 — among them) |
| `npm run test:engine` | **0 passed, 4 skipped — BLOCKED** |
| tenant-vs-schema parity checker | no differences; generated SQL equals generator output |

**Real defect found by the new tests and fixed in-phase:** `TenantDatabaseAdminService` ran `REVOKE … FROM PUBLIC` / `GRANT CONNECT` as the provisioning administrator. The administrator is not the database owner, so PostgreSQL silently ignored them and **any tenant role could connect to any other tenant database**. The cross-tenant connection test failed, the statements now run as the owner, creation verifies the ACL afterwards, and `drop` uses `SET ROLE <owner>` (+ owner inherits the app role to terminate its sessions). Also fixed: parity checker array typing, test transaction wrappers (the deferred trigger correctly rejected non-transactional user creation).

**Security tests of the master prompt covered so far:** #1/#2 (tenant A cannot reach B — at database-role level; HTTP-level resolution is Phase 6), #5 (parallel numbers — at counter level; business-level in Phase 11). #3, #4, #6, #7 belong to later phases.

**Not verified / open**
- `prisma migrate deploy` and `prisma migrate diff` (both schemas): Blocked.
- Docker image build/compose: not verified (no Docker). `Dockerfile` now also ships the tenant config.
- Parity checker uses a text parser, so its type/index/FK expectations are not independent of the SQL generator that shares that parser (names/columns are independently checked against Prisma's runtime model).
- Hardening backlog in `TENANT_DATABASE_DESIGN.md` §7 (PUBLIC CONNECT on the platform DB, protection of the provisioning credentials, credential storage/rotation).
- `npm audit` unchanged from Phase 3 (3 high via Prisma's `effect` dependency).


## Phase 5 — Tenant provisioning (2026-12-22)

**Description:** registration, persistent state machine, BullMQ worker and reconciler, AES-256-GCM credential storage, admin APIs, guarded cleanup CLI. Design and operations: `TENANT_PROVISIONING.md`.

**Migration created:** platform `20261222000000_tenant_provisioning` (additive: owner credential columns, job progress columns, `tenant_provisioning_events`, CHECKs, append-only trigger). Applied with plain SQL to throwaway databases only. No tenant migration.

**Files** (A = created, M = modified):
```
M	.env.example
M	README.md
M	backend/.env.example
M	backend/Dockerfile
M	backend/README.md
M	backend/package-lock.json
M	backend/package.json
A	backend/prisma/platform/migrations/20261222000000_tenant_provisioning/migration.sql
M	backend/prisma/platform/schema.prisma
A	backend/src/cli/provisioning-cleanup.ts
M	backend/src/core/config/env.validation.spec.ts
M	backend/src/core/config/env.validation.ts
M	backend/src/core/logging/logger.config.ts
M	backend/src/main.ts
M	backend/src/platform/platform.module.ts
A	backend/src/platform/tenants/provisioning.controller.ts
M	backend/src/platform/tenants/tenants.dto.ts
M	backend/src/platform/tenants/tenants.service.ts
A	backend/src/provisioning/credential-cipher.spec.ts
A	backend/src/provisioning/credential-cipher.ts
A	backend/src/provisioning/provisioning-errors.ts
A	backend/src/provisioning/provisioning-queue.service.ts
A	backend/src/provisioning/provisioning-runner.ts
A	backend/src/provisioning/provisioning-states.ts
A	backend/src/provisioning/provisioning.module.ts
A	backend/src/provisioning/provisioning.service.spec.ts
A	backend/src/provisioning/provisioning.service.ts
A	backend/src/provisioning/registration.dto.ts
A	backend/src/tenant-database/scram.ts
M	backend/src/tenant-database/tenant-database-admin.service.ts
M	backend/src/tenant-database/tenant-database.module.ts
A	backend/src/tenant-database/tenant-defaults.ts
M	backend/src/tenant-database/tenant-migrator.ts
A	backend/src/tenant-database/tenant-schema-verification.ts
A	backend/src/tenant-database/tenant-seed.ts
A	backend/test/fixtures/platform-init.schema.prisma
A	backend/test/helpers/crash-worker.ts
A	backend/test/helpers/provisioning-env.ts
A	backend/test/provisioning-queue.db-spec.ts
A	backend/test/provisioning.db-spec.ts
M	backend/test/schema.db-spec.ts
M	docker-compose.yml
A	docker/postgres-init/10-provisioner.sh
M	docs/saas/IMPLEMENTATION_PROGRESS.md
M	docs/saas/NEXT_STEPS.md
M	docs/saas/PRISMA_MIGRATION_BASELINE.md
M	docs/saas/TENANT_DATABASE_DESIGN.md
A	docs/saas/TENANT_PROVISIONING.md
```

**Commands after a clean `npm ci` (Node 22.24, PostgreSQL 16, Redis 7.0.15)**
| Command | Result |
|---|---|
| Baseline before any change: `test` / `test:e2e` / `test:db` / `test:engine` | 13 / 5 / 58 passed; 4 skipped |
| `prisma:validate`, `prisma:generate`, `typecheck`, `build` | exit 0 (dummy schema-engine binary for validate/generate) |
| `npm test` | 20 passed, 0 failed |
| `npm run test:e2e` | 5 passed, 0 failed |
| `npm run test:db` (run 3 times at the end) | 103 passed, 0 failed, 0 skipped |
| `npm run test:engine` | 0 passed, 4 skipped — **BLOCKED** |
| Built server, manual run (trace logging, PostgreSQL `log_statement=all`) | success and failure paths as expected; initial-admin, platform-admin passwords and encryption key absent from both logs; new role statements carry SCRAM verifiers only; cleanup CLI refused without `--confirm`, worked with it |
| `docker compose config` | exit 0 |
| `docker compose up --build` | **Not Verified** (no Docker daemon) |
| Init script against local PostgreSQL | exit 0 |

**Existing tests changed, and why:** platform table count 16 → 17; the init-migration generator check now compares with a Phase 4 schema snapshot (`test/fixtures`), live parity still uses the current schema; the env test uses a valid 32-byte key.

**Behaviour changes:** `TENANT_DB_ENCRYPTION_KEY` must now be base64 of 32 bytes (the old `-base64 48` advice is rejected); the slug is trimmed and lower-cased; `test:db` needs Redis.

**Defects found and fixed**
1. Phase 4: `CREATE ROLE` sent plaintext passwords, which a failed statement wrote to the PostgreSQL log (observed in the baseline run). Now SCRAM verifiers.
2. Found by a new test: a first attempt with a wrong admin URL froze that host/port in the stored connection, so retries could never succeed. The location now follows current configuration until the database is confirmed.

**Not covered / open:** default roles beyond administrator (Q1); no public self-registration; no key re-encryption command; job timeout is cooperative; the advisory lock needs a direct or session-pooled platform connection. `npm audit --omit=dev`: 4 high (`effect`, `mysql2`, via Prisma CLI packages; was 3).

## Phase 5 compliance audit (2026-12-22)

*Historical. Superseded since: engine tests (now 4 passed with the official engine), database suite (112 tests: 111 passed, 1 skipped; superuser rejection passed in the 44-test provisioning run), Docker Compose runtime and new-volume `CONNECT` (verified in isolation), the Compose superuser finding (fixed in part 1), Q1 and the approval document (not Phase 5 gates).*

Audited against the Phase 5 continuation prompt and the follow-up review instructions. **The separate "approval document" mentioned there was not received**, so nothing is verified against it.

| Requirement | Status | Evidence / remaining |
|---|---|---|
| State machine, persistence, resume, safe errors | PASS | `provisioning-runner.ts`; failure before/after every step |
| Registration API and duplicate prevention | PASS | `platform/tenants/*`; concurrent slug test |
| Default roles and permission catalogue | PARTIAL | administrator role only; catalogue provisional (Q1) |
| Physical database, role separation, migrations | PASS | role attribute, ownership, cross-tenant tests |
| AES-256-GCM credential storage | PASS | `credential-cipher.ts` + spec; table dump test. No re-encrypt command |
| `TENANT_DB_ADMIN_URL` isolation | PARTIAL | not used by request handling; superuser now refused (tested). Same process/env as API; Compose API uses a superuser on the platform DB |
| BullMQ retries, timeouts, duplicates, restart | PASS | `provisioning-queue.db-spec.ts`. Job timeout is cooperative |
| Concurrency | PASS | parallel runners, stale version, retry/cleanup races |
| Failure recovery and cleanup | PASS | one defect found and fixed (below) |
| PUBLIC CONNECT, new volumes | NOT VERIFIED | in init script; not run in Docker |
| PUBLIC CONNECT, existing database | BLOCKED | procedure rehearsed (`DATABASE_HARDENING.md`); not applied to or verified on the owner's database |
| Platform administration APIs | PASS | authorization tests |
| Migrations (Prisma engine) | BLOCKED | `test:engine` 4 skipped |
| Environment / Docker | NOT VERIFIED | `compose config` passed earlier; no daemon for build/up |
| Tests, typecheck, build | PASS | 20 unit, 5 e2e, 108 database (twice), 0 failed |
| Documentation | PASS | this file, `NEXT_STEPS.md`, `TENANT_PROVISIONING.md`, `DATABASE_HARDENING.md` |

**Defect fixed in the audit:** a manual retry during cleanup (reproduced), or a crash mid-cleanup, could drop the database but keep the resume point, so every later run failed. Cleanup now records the reset before dropping.
**Added:** superuser refusal; `docker/postgres-hardening/harden-connect.sql`; 5 tests (the superuser one is skipped unless `TEST_SUPERUSER_URL` is set).

## Phase 5 blockers closure, part 1 (2026-12-23)

*Historical. Blocked and Not Verified entries for Docker and the official engine are superseded by the Latest authoritative results. The existing database remains not accessed or hardened.*

**Task 1, PUBLIC CONNECT on the existing database: BLOCKED.** No database access, connection settings or Docker daemon. Nothing was applied to or verified on it.

**Task 2, API permissions: PASS for code and local verification; Docker NOT VERIFIED; existing deployment not yet switched.**
- Roles split: `clinic_api` (data only), `clinic_migrator` (owner), `clinic_provisioner`; superuser `clinic_admin` used by no service.
- `DATABASE_URL_PLATFORM_MIGRATE` added; production start-up refuses an over-privileged or owning role.
- Added `runtime-grants.sql`, `apply-runtime-grants.mjs`, `split-platform-roles.sql`, `least-privilege.ts`, `test/runtime-role.db-spec.ts` (4 tests). The engine test now blanks the migrate variable so it cannot reach a real database.
- Evidence: `npm run test:db` 112 passed (superuser test included); existing platform API suite run once as the API role, 18 passed; rehearsals in `DATABASE_HARDENING.md`.
- The finding in the audit above ("Compose API uses a superuser") is closed in the files; it stays open on any deployment not yet upgraded.

No Phase 6 work, no frontend change, no migration added or edited.

## Phase 5 blockers closure, part 2 (2026-12-23)

*Historical. Blocked and Not Verified entries for Docker and the official engine are superseded by the Latest authoritative results. The existing database remains not accessed or hardened.*

| Item | Status |
|---|---|
| Prisma engine tests | **PASS with a source-built engine** — 4 passed, 0 failed, 0 skipped. Official binary download not verified |
| Docker Compose runtime, init script on a fresh volume | **BLOCKED** — daemon 29.1.3 starts; `postgres:16-alpine`, `redis:7-alpine`, `node:22-alpine` fail DNS on pull |
| Compose volume isolation | STATIC REVIEW — only `pgdata`, `redisdata`; no `name:`/`external:`; `-p <name>` yields `<name>_pgdata`, `<name>_redisdata` |
| Dockerfile stages, init script, Redis settings, provisioning | SUBSTITUTE VERIFICATION passed (native Ubuntu; not Alpine, not containers) |
| Windows line endings | Fixed: `.gitattributes` (shell scripts and migration SQL stay LF) |

**Engine:** Prisma 7.10.1; `schema-engine-cli d1b3f377ca835d73fd50954a5e22128b9ebdd6b8`, built from `codeload.github.com/prisma/prisma-engines` at that commit with rustc 1.97.1, `cargo build --release --locked -p schema-engine-cli` (LTO off, lower optimisation; affects speed, not the dependency versions). Installed as `node_modules/@prisma/engines/schema-engine-debian-openssl-3.0.x`; Prisma accepted it through its own `--version` check. No cache/checksum file written, no override variable, test harness unchanged. Ran on a disposable cluster: `npm run test:engine`.

**Found:** `prisma migrate diff` misses triggers and CHECK constraints; the baseline procedure now requires a schema dump comparison. Baseline steps verified on a disposable psql-built database. This closes the "engine verification outstanding" note on Phases 3–5 for the source-built engine only.

**Rest of the final run:** `prisma:validate`, `prisma:generate`, `typecheck`, `build` exit 0; `npm test` 20, `test:e2e` 5, `test:db` 112 passed (0 failed, 0 skipped); `test:engine` 4 passed.

## Documentation consistency audit (2026-12-23)
Documentation only; no tests, database or container runs, so the results above are unchanged. Corrected setup, migration and backup instructions that no longer matched the role split, and outdated engine notes, in both READMEs and the `docs/saas` design, baseline, hardening and provisioning documents. The reworded procedures have not been re-run.
