# TENANT_DATABASE_DESIGN.md — Phase 4 (implemented and tested)

Last reviewed against the implementation: 2026-12-23.

Scope: **B1 only** — identity, users, roles, permissions, branches, organisation settings, audit, counters. Patients, employees, payroll and every other domain arrive with their own phases as new tenant migrations. Source of truth: `backend/prisma/tenant/schema.prisma` and `backend/prisma/tenant/migrations/20261221120000_b1_identity_org_settings/migration.sql`.

## 1. Physical model: one PostgreSQL database per organisation
- One database per medical organisation (never a schema inside a shared database): `clinic_t_<12 hex>`.
- Three PostgreSQL roles per tenant, created by `TenantDatabaseAdminService` through a server-level provisioning role (`TENANT_DB_ADMIN_URL`: CREATEDB + CREATEROLE, **not** superuser):

| Role | Purpose | Can |
|---|---|---|
| `…_owner` | owns the database and every object; used only by provisioning, migration, schema verification and cleanup, never to serve requests | DDL; connection limit 5 |
| `…_app` | runtime role: seeds the initial data during provisioning; will serve tenant requests from Phase 6 | `SELECT/INSERT/UPDATE/DELETE` on tables; `USAGE` on schema `public`; **cannot** ALTER/DROP/TRUNCATE, disable triggers, create objects, read `tenant_meta`, create roles/databases |
| provisioning admin | creates and drops tenant databases; refused if it is a superuser | can `SET ROLE` to an owner (needed to drop); has no direct data privileges |

- `PUBLIC` has no privileges on a tenant database (revoked **as the owner**; an earlier version ran the REVOKE as the administrator, where it silently did nothing — caught by the cross-tenant connection test, see progress file). A role of tenant A therefore cannot even connect to tenant B's database.
- Default privileges let tables created by later migrations be usable by `…_app` automatically.
- Generated credentials (24 random bytes, base64url) are stored encrypted **before** the objects are created (Phase 5, `TENANT_PROVISIONING.md`). PostgreSQL only receives SCRAM verifiers; Phase 4 sent plaintext, which a failed statement wrote to the server log.

## 2. Tables (13)
| Table | Notes |
|---|---|
| `branches` | `code`/`code_norm` and `name`/`name_norm` unique (normalised like the frontend `normKey`); CHECK: no whitespace in code, non-empty; `is_active` |
| `users` | `username_norm` unique (CHECK `= lower(username)`, no whitespace); `main_branch_id` NOT NULL → branches (RESTRICT); `all_branches`; `login_allowed`; `active`; `max_discount` numeric(5,2) CHECK 0..100; lockout fields; `version` for optimistic locking; `employee_id` UNIQUE, **no FK yet** (employees arrive in Phase 12) |
| `user_branch_access` | (user, branch) PK; user CASCADE, branch RESTRICT. Single branch = 1 row, several = N rows, all branches = `users.all_branches = true` |
| `roles` | `name_norm` unique; `is_system` roles cannot be deleted, renamed or un-flagged (trigger) |
| `permissions` | catalogue of keys `resource.action[.sub]`, CHECK format `^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$` |
| `role_permissions`, `user_roles` | join tables; removing a role cascades its permissions; a role or permission **in use** cannot be deleted (RESTRICT) |
| `role_screens` | bridge to today's frontend "permission groups" (screen paths, CHECK starts with `/`) |
| `sessions`, `password_reset_tokens` | only SHA-256 token hashes stored; CASCADE with the user; CHECK expiry after creation |
| `audit_logs` | append-only (trigger rejects UPDATE/DELETE); FKs RESTRICT so referenced users/branches can never be deleted |
| `settings` | `key` (format-checked) → `value jsonb`, `version`, `updated_by` FK |
| `document_counters` | `(key, branch_id)`; plus a partial unique index for the global counter (`branch_id IS NULL`) |

## 3. Branch rules (enforced by the database, not only by code)
1. A tenant has any number of branches.
2. A user must have access to its **main branch** unless `all_branches` is set. Implemented by two **deferred constraint triggers** checked at COMMIT, so a user and its access rows can be written in one transaction in any order; deleting the main-branch access row, switching the main branch to one without access, or turning `all_branches` off without access is rejected.
3. Users are not deleted once they appear in the audit trail (deactivate instead). Branches in use cannot be deleted.
Request-time branch filtering (`WHERE branch_id IN (allowed)`) is Phase 8.

## 4. Safe numbering
`next_document_number(key, branch_id DEFAULT NULL)` is a single atomic UPSERT: concurrent callers queue on the counter row, so numbers are never duplicated; a rolled-back caller gives its number back (gap-free); callers for the same key are serialised (accepted trade-off). `bump_document_counter_to(key, value, branch_id)` raises a counter to a floor (never lowers) so imports of legacy data continue after the highest existing number. Whether the legacy "smallest unused file number" behaviour is kept is still open question **Q-DB1**; the default remains a monotonic counter.

## 5. Tenant migrations (`TenantMigrator`)
- Folder layout identical to Prisma Migrate: `prisma/tenant/migrations/<14-digit timestamp>_<snake_name>/migration.sql` + `migration_lock.toml`.
- Applied in name order, **each in its own transaction together with its bookkeeping row** (all-or-nothing); guarded by a PostgreSQL advisory lock so concurrent migrators serialise.
- Bookkeeping: `tenant_meta.migrations(name, checksum sha256, applied_at, execution_ms)` in a schema the runtime role cannot see.
- Safe to re-run: applied migrations are skipped. Refused **before any change**: edited file (`CHECKSUM_MISMATCH`), database newer than code (`UNKNOWN_APPLIED`), un-applied migration older than an applied one (`OUT_OF_ORDER`), bad folder name, empty file.
- It does **not** write Prisma's `_prisma_migrations`; adopting `prisma migrate deploy` later requires baselining each tenant (see `PRISMA_MIGRATION_BASELINE.md`).
- The SQL = **generated** DDL (from `schema.prisma` by `tools/schema-to-sql.ts`, Prisma naming) + a marked **hand-authored** part (CHECKs, partial index, triggers, functions). A test asserts the generated part equals the generator output, so schema.prisma and the SQL cannot silently diverge. This generator was a stop-gap while the Prisma schema engine could not run; its output was compared byte-for-byte with the earlier platform migration. On 2026-12-23 `migrate deploy` and `migrate diff` passed for these migrations with a source-built engine (disposable databases).

## 6. Verification map (all executed against real PostgreSQL 16)
| Requirement | Test |
|---|---|
| Two independent tenant databases | `tenant-database.db-spec` «creates two physically separate databases…» |
| Data in A never visible in B (Prisma + app role); same natural keys allowed in both; counters independent | «data written in tenant A never appears in tenant B…» |
| A's roles cannot connect to B (and reverse) | «roles of tenant A cannot connect to tenant B…» |
| Runtime role is DML-only | «the application role gets DML only…» |
| Re-applying migrations does not duplicate or damage | «status before… second run applies nothing and keeps data» |
| Concurrent migrators | «concurrent migrators…» (4 at once → applied exactly once) |
| Failed migration rolls back; edited/unknown/out-of-order refused | «with custom migration folders» (2 tests) |
| Constraints and relations | `tenant-constraints.db-spec` (8 tests) |
| Safe numbering under concurrency, rollback, bump | `document counters` (5 tests, 50 parallel calls on 10 connections) |
| Schema parity (names/types/nullability/defaults/indexes/FKs/enums) | «parity: tenant database vs schema.prisma» — **not** `prisma migrate diff` |

## 7. Known limitations / hardening backlog
- `prisma migrate deploy/diff` against these schemas: **Passed** on 2026-12-23 with a source-built Prisma 7.10.1 engine on disposable databases (`npm run test:engine`, 4/4; earlier BLOCKED). The suite with the officially downloaded engine later **passed** on 2026-12-23 (4 passed, 0 failed, 0 skipped; platform and tenant deploy and diff). `migrate diff` does not compare triggers, functions or CHECK constraints.
- The provisioning administrator can `SET ROLE` to a tenant owner, hence read tenant data: protect `TENANT_DB_ADMIN_URL`, use it only from the provisioning/migration workflow, never from request handling.
- Tenant roles can `CONNECT` to databases that grant CONNECT to PUBLIC by default (the platform DB, `postgres`, `template1`) though they can read nothing there. Deployment hardening: `REVOKE CONNECT ON DATABASE <platform db> FROM PUBLIC` (and for `postgres`). New Docker volumes get this from `docker/postgres-init`; existing databases need the manual procedure in `DATABASE_HARDENING.md`.
- `users.employee_id` has no foreign key until Phase 12.
- **Not built yet:** a fleet migrator for existing tenants (provisioning migrates only new ones and records `tenants.schema_version`; decision in Phase 6, see `NEXT_STEPS.md`) and rotation of tenant credentials.
- The `…_owner` password is needed for each future migration; Phase 5 stores it encrypted (`tenant_database_connections.owner_password_enc`).
