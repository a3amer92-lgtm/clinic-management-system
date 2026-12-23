# NEXT_STEPS.md

Last updated: 2026-12-23.

**Current phase:** 5 — implementation and isolated verification **complete**. **Not a statement of production readiness** (see *Production prerequisites*). **Phase 6 is Pending / Not Started.**

**Before continuing:** `git status`; start PostgreSQL 16 and Redis. `test:db` and `test:engine` expect a disposable server with role `clinic_platform` / password `dev_platform_pw` (CREATEDB + CREATEROLE), or set `TEST_DATABASE_ADMIN_URL`; never point it at a server holding real data. The superuser rejection test also needs `TEST_SUPERUSER_URL` (isolated server only); without it that test is skipped. Also in `backend/` set `DATABASE_URL_PLATFORM` and `DATABASE_URL_TENANT=postgresql://x:y@h/d`, then `npm ci && npm run prisma:generate && npm run typecheck && npm run build && npm test && npm run test:e2e && npm run test:db && npm run test:engine`. Offline, `prisma generate`/`validate` need `PRISMA_SCHEMA_ENGINE_BINARY` set; unset it for `test:engine`.

## Phase 5 verification (results as of 2026-12-23)

### Isolated Docker Compose (project `clinic-phase5-verify`): passed
- Built and started; PostgreSQL 16, Redis 7 and the backend healthy.
- Platform migrations completed; runtime privileges applied to `clinic_api`.
- Role separation and database `CONNECT` restrictions verified.
- Redis `maxmemory-policy` verified as `noeviction`.
- A real tenant was provisioned: `pending → db_created → migrated → seeded → admin_created → activated`.
- Tenant credentials were encrypted; the tenant database and tenant-specific roles were verified.
- The original database was not used or modified.

### Tests
| Run | Tests | Passed | Failed | Skipped |
|---|---|---|---|---|
| Complete database suite (rebuilt current test image) | 112 | 111 | 0 | 1 (`TEST_SUPERUSER_URL` not provided) |
| Official downloaded Prisma engine suite | 4 | 4 | 0 | 0 |
| Provisioning database test file, run afterwards | 44 | 44 | 0 | 0 (0 cancelled) |

- The engine suite passed both platform and tenant migration deployment and migration-diff checks.
- The provisioning run had all required isolated PostgreSQL and Redis variables. It includes the test that refuses provisioning when `TENANT_DB_ADMIN_URL` uses a PostgreSQL superuser, which verifies the test skipped in the database suite.
- **Do not add these counts together as unique tests:** the 44 provisioning tests overlap with the database suite.

## Production prerequisites (owner; separate from Phase 5 implementation)
**Back up, then upgrade, split the roles and harden the existing database** (`DATABASE_HARDENING.md`), and record the verification output.

- The owner's existing database has **not** been modified.
- Existing database hardening has **not** been applied or verified.
- This does not invalidate the successful isolated Phase 5 verification.
- Backup and restore procedures have not been fully rehearsed.

When baselining that database, use the schema dump comparison (`PRISMA_MIGRATION_BASELINE.md`).

## Re-running the isolated Compose verification (reference)
The commands use the project name `clinic-verify`; the verified run used `clinic-phase5-verify`.

Fill `.env` from `.env.example` (four database passwords, `SESSION_SECRET`, `TENANT_DB_ENCRYPTION_KEY`). `docker volume ls` must show nothing starting `clinic-verify`; ports 5432, 6379, 3000 must be free. Never use `down -v` or `prune` against your own project.
```bash
docker compose -p clinic-verify up --build -d
docker compose -p clinic-verify ps -a        # migrate: exit 0; backend: healthy
docker compose -p clinic-verify logs postgres migrate backend
docker compose -p clinic-verify exec postgres psql -U clinic_admin -d clinic_platform -c "select rolname,rolcanlogin,rolsuper,rolcreatedb,rolcreaterole,rolreplication from pg_roles where rolname like 'clinic%'" -c "select datname,datacl from pg_database"
docker compose -p clinic-verify exec redis redis-cli config get maxmemory-policy
docker compose -p clinic-verify exec -e PLATFORM_ADMIN_EMAIL=... -e PLATFORM_ADMIN_PASSWORD=... backend node dist/cli/platform-seed.js
```
Then sign in, register a test tenant through `POST /platform/tenants`, and confirm it becomes `active`.

## Phase 6 tasks (when approved)
1. Connection manager: resolve tenant from a trusted source, load `tenant_database_connections`, decrypt with `CredentialCipher`, build a Prisma tenant client with the **app** role only.
2. Allow only `active` / `trial` / `grace`; reject `provisioning`, `suspended`, `expired`, `failed`.
3. Bounded LRU of clients honouring `pool_max`; idle eviction; invalidate on suspension and credential change.
4. Cross-tenant tests at HTTP level (swapped ids, headers, cookies).
5. Decide how existing tenants receive new tenant migrations (fleet migrator using owner credentials, updating `tenants.schema_version`).

## Later decisions and tasks (not Phase 5 blockers)
- **Q1** permission matrix and further default roles: before Phase 8.
- Public self-service registration (yes/no), Q4, Q5, Q6, Q-DB1…Q-DB4.
- Before production: back up `TENANT_DB_ENCRYPTION_KEY` separately; add a re-encrypt command for key rotation (Phase 14).
- `npm audit --omit=dev` (last checked at Phase 5 delivery): 4 high (`effect`, `mysql2`) through the Prisma CLI packages. Re-check on each Prisma update.
