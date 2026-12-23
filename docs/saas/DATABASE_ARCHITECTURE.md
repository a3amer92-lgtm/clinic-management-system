# DATABASE_ARCHITECTURE.md  *(proposed design)*

## 1. Topology

- **Platform DB** (`clinic_platform`): platform-level data only. Never contains patients, employees, payroll, or any tenant operational data.
- **Tenant DB** (`clinic_t_<shortid>`): one PostgreSQL database per organisation, same server or different servers (`tenant_database_connections.host` allows moving a tenant). Branches are **rows** inside the tenant DB, not separate databases.
- **As implemented:** per tenant an `…_owner` role (migrations, owns objects) and an `…_app` role (DML only); PUBLIC has no privileges on tenant databases; the provisioning role holds `CREATEDB`/`CREATEROLE` (not superuser) and is never used by request handling. See `TENANT_DATABASE_DESIGN.md`.
- **Platform database roles (2026-12-23):** a migration role that owns it and an unprivileged API role; see `DATABASE_HARDENING.md`.

## 2. Naming and conventions

`snake_case` tables/columns (Prisma `@@map`/`@map`); plural table names; `id uuid` PK; `created_at`, `updated_at timestamptz`; `created_by uuid` where authorship matters; business dates as `date`; money `numeric(14,2)`; enums as PostgreSQL enums for closed state machines (e.g. `payroll_run_stage`), and lookup tables for admin-editable lists (leave types, movement types). Arabic strings are stored as UTF-8 `text`; uniqueness checks that the frontend does after Arabic normalisation (أإآ→ا, ى→ي, ة→ه, diacritics, Arabic digits) are stored in a `*_norm` column with the unique index, filled by one shared normaliser function.

## 3. Migrations

- Two independent Prisma migration histories: `prisma/platform/migrations`, `prisma/tenant/migrations`.
- **As implemented in Phase 4:** tenant migrations are applied by `TenantMigrator` (ordered SQL folders in Prisma layout, per-migration transaction, checksum bookkeeping in `tenant_meta.migrations`, advisory lock). Prisma Migrate adoption path: `PRISMA_MIGRATION_BASELINE.md`. Original plan, for reference: tenant migrations applied with `prisma migrate deploy` against each tenant DB: at provisioning, and by a **fleet migrator** command (`tenants:migrate --all`, resumable, one tenant at a time, records `schema_version` per tenant in the platform DB; a tenant whose migration fails is flagged and blocked from the new code version rather than half-migrated).
- Migrations are forward-only and backward-compatible for one release (expand → migrate → contract), so a rolling deploy cannot break tenants not yet migrated.

## 4. Numbering and concurrency

- `document_counters(key, branch_id nullable, last_value)` with `UPDATE … SET last_value = last_value + 1 … RETURNING` inside the same transaction as the insert, giving gap-tolerant, duplicate-free numbers (file number, visit code, contract number, advance `seq`, settings codes).
- Existing semantics preserved: file number "smallest unused positive integer" is implemented by an explicit rule decision (Q-DB1 in the plan): either keep it with an advisory lock + `generate_series` search, or move to a monotonic counter. Default until decided: **monotonic counter, seeded to max(existing)+1**, because reuse of numbers conflicts with the audit trail.
- Optimistic concurrency (`version int`) on records edited by several users (payroll settings, contracts, employee cards).
- Payroll run uniqueness: `UNIQUE (year, month)` and immutability enforced by a DB trigger that rejects `UPDATE` of anything except `stage`, `sent_*`, `disbursement_*`, `closed_*`; `payroll_run_events` is insert-only (revoke UPDATE/DELETE from the app role).

## 5. Branch scoping

Branch-scoped tables carry `branch_id uuid NOT NULL REFERENCES branches(id)`: visits, appointments, receptions, queue, cashier/vault, inventory stock, attendance devices. Employee/HR data is tenant-wide with an employee's home branch. A `user_branch_access` table + `users.all_branches boolean` implement single/multiple/all access; every branch-scoped query goes through a repository helper that injects `branch_id IN (allowed)`; direct Prisma use in controllers is forbidden by lint rule.

## 6. Isolation guarantees and how they are tested

| Guarantee | Mechanism | Test (Phase) |
|---|---|---|
| Tenant A cannot read B | separate DB + separate DB role; client chosen from authenticated session | cross-tenant read/write attempt, swapped ids/headers/cookies (6, 7) |
| Connection never leaks across requests | per-request client via `AsyncLocalStorage`, no globals | interleaved concurrent requests (6) |
| Incomplete tenant never active | `activated` is the last provisioning step; guard rejects non-active | kill provisioning at each step (5) |
| No duplicate business numbers | counter row lock | 50 parallel creates, assert uniqueness (11) |
| Branch isolation | repository helper + guard | user with branch X requests branch Y (8) |

## 7. Retention and deletion

Patient and payroll records are retained; "delete" for users/employees = deactivate. Tenant offboarding = suspend → export → scheduled `DROP DATABASE` by explicit platform-admin action with a recorded approval. Audit logs are append-only (UPDATE/DELETE revoked).
