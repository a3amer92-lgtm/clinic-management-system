# NEXT_STEPS.md

Last updated: 2026-12-23.

**Current phase:** 5 **Blocked** (implementation done, not Completed) → **Phase 6 is Pending and not started**.

**Before continuing:** `git status`; start PostgreSQL 16 and Redis. `test:db` and `test:engine` expect a disposable server with role `clinic_platform` / password `dev_platform_pw` (CREATEDB + CREATEROLE), or set `TEST_DATABASE_ADMIN_URL`; never point it at a server holding real data. Also in `backend/` set `DATABASE_URL_PLATFORM` and `DATABASE_URL_TENANT=postgresql://x:y@h/d`, then `npm ci && npm run prisma:generate && npm run typecheck && npm run build && npm test && npm run test:e2e && npm run test:db && npm run test:engine`. Offline, `prisma generate`/`validate` need `PRISMA_SCHEMA_ENGINE_BINARY` set; unset it for `test:engine`.

## To close Phase 5 (owner)
1. **Blocking:** on a networked Docker host, run the isolated Compose verification below.
2. **Blocking:** back up, then upgrade and harden the existing database (`DATABASE_HARDENING.md`) and record the verification output.
3. `npm run test:engine` with the officially downloaded engine, or accept the source-built result in writing.

When baselining that database, use the schema dump comparison (`PRISMA_MIGRATION_BASELINE.md`).

### Isolated Compose verification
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
