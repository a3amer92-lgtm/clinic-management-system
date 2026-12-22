# NEXT_STEPS.md

**Current phase:** 5 implemented, **not fully approved** → **Phase 6 is NOT started**.

## To close Phase 5 (owner)
1. **Upgrade and harden the existing database** with `DATABASE_HARDENING.md` (backup first); record the step 4 output.
2. Set the new variables (`PLATFORM_MIGRATOR_PASSWORD`, `PLATFORM_API_PASSWORD`); production will not start on an owner or superuser role.
3. Part 2 of the blocker closure (not started; awaiting instructions).
4. Still open from the audit: Prisma engine run, Docker build/up, Q1 default roles, approval document.

## Phase 6 tasks (when approved)
1. Connection manager: resolve tenant from a trusted source, load `tenant_database_connections`, decrypt with `CredentialCipher`, build a Prisma tenant client with the **app** role only.
2. Allow only `active` / `trial` / `grace`; reject `provisioning`, `suspended`, `expired`, `failed`.
3. Bounded LRU of clients honouring `pool_max`; idle eviction; invalidate on suspension and credential change.
4. Cross-tenant tests at HTTP level (swapped ids, headers, cookies).
5. Decide how existing tenants receive new tenant migrations (fleet migrator using owner credentials, updating `tenants.schema_version`).

## Open items needing a networked machine / owner
- `npm run test:engine` where `binaries.prisma.sh` is reachable; then baseline per `PRISMA_MIGRATION_BASELINE.md` (both platform migrations).
- `docker compose up --build`, including the new `migrate` service and `docker/postgres-init`.
- Owner decisions: **Q1** permission matrix and default roles (before Phase 8), public self-service registration (yes/no), Q4, Q5, Q6, Q-DB1…Q-DB4.
- Before production: back up `TENANT_DB_ENCRYPTION_KEY` separately; add a re-encrypt command for key rotation (Phase 14).
- `npm audit --omit=dev`: 4 high (`effect`, `mysql2`), all through the Prisma CLI packages. Re-check on each Prisma update.
