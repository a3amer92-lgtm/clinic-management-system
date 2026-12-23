# PRISMA_MIGRATION_BASELINE.md — how to adopt Prisma Migrate for databases created with `psql`

**Status (2026-12-23):** section A and section B steps 1–4 were run on disposable PostgreSQL 16 databases, and an earlier form of the schema dump comparison was tested separately, with a schema engine **built from Prisma's source** at the pinned commit (the official download is unreachable here). Not run on the owner's database. The detection queries, the decision table, the revised dump comparison and section C have not been run.

**Note (2026-12-23, later):** the engine test suite subsequently passed with the officially downloaded Prisma engine (4 passed, 0 failed, 0 skipped; platform and tenant deploy and diff). This does not extend to the baseline steps or the dump comparison above, which are not recorded as re-run with it.

## Current state (observed 2026-12-21)
*This describes the authoring environment's development database, not the owner's. Inspect yours before acting.*
- **Platform database**: migration `20261221000000_init` was applied with `psql -1`. Read-only check on the development database: `to_regclass('public._prisma_migrations')` is `NULL`, i.e. **Prisma has no migration history** there; 16 tables exist. A test asserts this state for any psql-applied database.
- **Tenant databases**: migrations are applied by `TenantMigrator` and recorded in `tenant_meta.migrations`, not in `_prisma_migrations`.

## Before any command here
- **Which variable:** `prisma.platform.config.ts` uses `DATABASE_URL_PLATFORM_MIGRATE` if set and only otherwise `DATABASE_URL_PLATFORM`. Exporting `DATABASE_URL_PLATFORM` does **not** redirect Prisma while the migrate variable is set. Set `DATABASE_URL_PLATFORM_MIGRATE` to the intended database and `echo` its host and database name (not the password) before running anything.
- **Which role:** the owner of the platform tables: the migration role after the role split, the current owner before it. The API role cannot run DDL or read `_prisma_migrations`.
- **Backup first**, and prove it restores (`DATABASE_HARDENING.md`, step 1). Stop the API.
- After any migration on a split-role database run `node tools/apply-runtime-grants.mjs` (from `backend/`).

## Which method applies
Two separate facts decide this: **what objects exist** (schema) and **what Prisma has recorded** (history). Check both, as the owner of the platform tables. Both queries only read. **Neither has been executed**; they were written from the two migration files.

### 1. Schema state
Save as `detect.sql` and run `psql "$DATABASE_URL_PLATFORM_MIGRATE" -v ON_ERROR_STOP=1 -f detect.sql`.
```sql
BEGIN TRANSACTION READ ONLY;
WITH expected(phase, kind, tbl, name, def) AS (VALUES
    ('init','type','','TenantStatus',''),
    ('init','type','','BillingInterval',''),
    ('init','type','','SubscriptionStatus',''),
    ('init','type','','InvoiceStatus',''),
    ('init','type','','PaymentStatus',''),
    ('init','type','','ProvisioningState',''),
    ('init','type','','PlatformUserStatus',''),
    ('init','table','','tenants',''),
    ('init','constraint','tenants','tenants_pkey','p'),
    ('init','index','tenants','tenants_pkey',''),
    ('init','table','','tenant_database_connections',''),
    ('init','constraint','tenant_database_connections','tenant_database_connections_pkey','p'),
    ('init','index','tenant_database_connections','tenant_database_connections_pkey',''),
    ('init','table','','subscription_plans',''),
    ('init','constraint','subscription_plans','subscription_plans_pkey','p'),
    ('init','index','subscription_plans','subscription_plans_pkey',''),
    ('init','table','','plan_features',''),
    ('init','constraint','plan_features','plan_features_pkey','p'),
    ('init','index','plan_features','plan_features_pkey',''),
    ('init','table','','subscriptions',''),
    ('init','constraint','subscriptions','subscriptions_pkey','p'),
    ('init','index','subscriptions','subscriptions_pkey',''),
    ('init','table','','subscription_events',''),
    ('init','constraint','subscription_events','subscription_events_pkey','p'),
    ('init','index','subscription_events','subscription_events_pkey',''),
    ('init','table','','subscription_invoices',''),
    ('init','constraint','subscription_invoices','subscription_invoices_pkey','p'),
    ('init','index','subscription_invoices','subscription_invoices_pkey',''),
    ('init','table','','subscription_payments',''),
    ('init','constraint','subscription_payments','subscription_payments_pkey','p'),
    ('init','index','subscription_payments','subscription_payments_pkey',''),
    ('init','table','','platform_users',''),
    ('init','constraint','platform_users','platform_users_pkey','p'),
    ('init','index','platform_users','platform_users_pkey',''),
    ('init','table','','platform_roles',''),
    ('init','constraint','platform_roles','platform_roles_pkey','p'),
    ('init','index','platform_roles','platform_roles_pkey',''),
    ('init','table','','platform_permissions',''),
    ('init','constraint','platform_permissions','platform_permissions_pkey','p'),
    ('init','index','platform_permissions','platform_permissions_pkey',''),
    ('init','table','','platform_role_permissions',''),
    ('init','constraint','platform_role_permissions','platform_role_permissions_pkey','p'),
    ('init','index','platform_role_permissions','platform_role_permissions_pkey',''),
    ('init','table','','platform_user_roles',''),
    ('init','constraint','platform_user_roles','platform_user_roles_pkey','p'),
    ('init','index','platform_user_roles','platform_user_roles_pkey',''),
    ('init','table','','tenant_provisioning_jobs',''),
    ('init','constraint','tenant_provisioning_jobs','tenant_provisioning_jobs_pkey','p'),
    ('init','index','tenant_provisioning_jobs','tenant_provisioning_jobs_pkey',''),
    ('init','table','','platform_audit_logs',''),
    ('init','constraint','platform_audit_logs','platform_audit_logs_pkey','p'),
    ('init','index','platform_audit_logs','platform_audit_logs_pkey',''),
    ('init','table','','platform_sessions',''),
    ('init','constraint','platform_sessions','platform_sessions_pkey','p'),
    ('init','index','platform_sessions','platform_sessions_pkey',''),
    ('init','constraint','tenant_database_connections','tenant_database_connections_tenant_id_fkey','f'),
    ('init','constraint','plan_features','plan_features_plan_id_fkey','f'),
    ('init','constraint','subscriptions','subscriptions_tenant_id_fkey','f'),
    ('init','constraint','subscriptions','subscriptions_plan_id_fkey','f'),
    ('init','constraint','subscriptions','subscriptions_pending_plan_id_fkey','f'),
    ('init','constraint','subscription_events','subscription_events_subscription_id_fkey','f'),
    ('init','constraint','subscription_invoices','subscription_invoices_subscription_id_fkey','f'),
    ('init','constraint','subscription_payments','subscription_payments_invoice_id_fkey','f'),
    ('init','constraint','platform_role_permissions','platform_role_permissions_role_id_fkey','f'),
    ('init','constraint','platform_role_permissions','platform_role_permissions_permission_id_fkey','f'),
    ('init','constraint','platform_user_roles','platform_user_roles_user_id_fkey','f'),
    ('init','constraint','platform_user_roles','platform_user_roles_role_id_fkey','f'),
    ('init','constraint','tenant_provisioning_jobs','tenant_provisioning_jobs_tenant_id_fkey','f'),
    ('init','constraint','platform_audit_logs','platform_audit_logs_actor_id_fkey','f'),
    ('init','constraint','platform_audit_logs','platform_audit_logs_tenant_id_fkey','f'),
    ('init','constraint','platform_sessions','platform_sessions_user_id_fkey','f'),
    ('init','constraint','tenants','tenants_slug_format_chk','c'),
    ('init','constraint','tenant_database_connections','tenant_database_connections_pool_max_chk','c'),
    ('init','constraint','subscription_plans','subscription_plans_price_chk','c'),
    ('init','constraint','subscription_plans','subscription_plans_trial_days_chk','c'),
    ('init','constraint','subscription_plans','subscription_plans_limits_chk','c'),
    ('init','constraint','subscriptions','subscriptions_period_chk','c'),
    ('init','constraint','subscription_invoices','subscription_invoices_amount_chk','c'),
    ('init','constraint','subscription_payments','subscription_payments_amount_chk','c'),
    ('init','constraint','tenant_provisioning_jobs','tenant_provisioning_jobs_attempt_chk','c'),
    ('init','index','tenants','tenants_slug_key',''),
    ('init','index','tenant_database_connections','tenant_database_connections_tenant_id_key',''),
    ('init','index','tenant_database_connections','tenant_database_connections_database_name_key',''),
    ('init','index','subscription_plans','subscription_plans_code_key',''),
    ('init','index','plan_features','plan_features_plan_id_feature_key_key',''),
    ('init','index','subscription_invoices','subscription_invoices_number_key',''),
    ('init','index','subscription_payments','subscription_payments_idempotency_key_key',''),
    ('init','index','subscription_payments','subscription_payments_provider_provider_ref_key',''),
    ('init','index','platform_users','platform_users_email_key',''),
    ('init','index','platform_roles','platform_roles_name_key',''),
    ('init','index','platform_permissions','platform_permissions_key_key',''),
    ('init','index','platform_sessions','platform_sessions_token_hash_key',''),
    ('init','index','subscriptions','subscriptions_tenant_id_idx',''),
    ('init','index','subscription_events','subscription_events_subscription_id_created_at_idx',''),
    ('init','index','subscription_invoices','subscription_invoices_subscription_id_idx',''),
    ('init','index','subscription_payments','subscription_payments_invoice_id_idx',''),
    ('init','index','tenant_provisioning_jobs','tenant_provisioning_jobs_tenant_id_idx',''),
    ('init','index','platform_audit_logs','platform_audit_logs_tenant_id_created_at_idx',''),
    ('init','index','platform_audit_logs','platform_audit_logs_actor_id_created_at_idx',''),
    ('init','index','platform_sessions','platform_sessions_user_id_idx',''),
    ('init','index','subscriptions','subscriptions_one_live_per_tenant',''),
    ('init','index','tenant_provisioning_jobs','tenant_provisioning_jobs_one_open_per_tenant',''),
    ('init','function','','platform_reject_mutation',''),
    ('init','trigger','subscription_events','subscription_events_append_only',''),
    ('init','trigger','platform_audit_logs','platform_audit_logs_append_only',''),
    ('p5','table','','tenant_provisioning_events',''),
    ('p5','constraint','tenant_provisioning_events','tenant_provisioning_events_pkey','p'),
    ('p5','index','tenant_provisioning_events','tenant_provisioning_events_pkey',''),
    ('p5','constraint','tenant_provisioning_events','tenant_provisioning_events_job_id_fkey','f'),
    ('p5','constraint','tenant_database_connections','tenant_database_connections_owner_pair_chk','c'),
    ('p5','constraint','tenant_provisioning_jobs','tenant_provisioning_jobs_progress_chk','c'),
    ('p5','constraint','tenants','tenants_live_requires_provisioned_chk','c'),
    ('p5','index','tenant_provisioning_events','tenant_provisioning_events_job_id_created_at_idx',''),
    ('p5','trigger','tenant_provisioning_events','tenant_provisioning_events_append_only',''),
    ('p5','column','tenant_database_connections','owner_user','character varying(63)|f|f'),
    ('p5','column','tenant_database_connections','owner_password_enc','text|f|f'),
    ('p5','column','tenant_provisioning_jobs','completed_step','"ProvisioningState"|t|t'),
    ('p5','column','tenant_provisioning_jobs','failed_step','"ProvisioningState"|f|f'),
    ('p5','column','tenant_provisioning_jobs','max_attempts','integer|t|t'),
    ('p5','column','tenant_provisioning_jobs','next_attempt_at','timestamp(6) with time zone|f|f'),
    ('p5','column','tenant_provisioning_jobs','version','integer|t|t'),
    ('p5','column','tenant_provisioning_jobs','payload','jsonb|t|t'),
    ('p5','column','tenant_provisioning_events','id','uuid|t|f'),
    ('p5','column','tenant_provisioning_events','job_id','uuid|t|f'),
    ('p5','column','tenant_provisioning_events','type','character varying(32)|t|f'),
    ('p5','column','tenant_provisioning_events','from_state','"ProvisioningState"|f|f'),
    ('p5','column','tenant_provisioning_events','to_state','"ProvisioningState"|t|f'),
    ('p5','column','tenant_provisioning_events','step','"ProvisioningState"|f|f'),
    ('p5','column','tenant_provisioning_events','attempt','integer|t|f'),
    ('p5','column','tenant_provisioning_events','error_code','character varying(96)|f|f'),
    ('p5','column','tenant_provisioning_events','created_at','timestamp(6) with time zone|t|t')
),
ns AS (SELECT oid FROM pg_namespace WHERE nspname = 'public'),
-- What exists in schema public. _prisma_migrations is history, not application schema.
found(kind, tbl, name, def) AS (
    SELECT CASE WHEN c.relkind IN ('r', 'p') THEN 'table' ELSE 'relation' END, '', c.relname::text, ''
      FROM pg_class c, ns WHERE c.relnamespace = ns.oid AND c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')
       AND c.relname <> '_prisma_migrations'
  UNION ALL
    SELECT 'type', '', t.typname::text, '' FROM pg_type t, ns WHERE t.typnamespace = ns.oid AND t.typtype IN ('e', 'd')
  UNION ALL
    SELECT 'function', '', p.proname::text, '' FROM pg_proc p, ns WHERE p.pronamespace = ns.oid
       AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')
  UNION ALL
    SELECT 'constraint', c.relname::text, k.conname::text, k.contype::text
      FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid, ns
     WHERE c.relnamespace = ns.oid AND k.contype IN ('p', 'f', 'c', 'u', 'x') AND c.relname <> '_prisma_migrations'
  UNION ALL
    SELECT 'index', c.relname::text, i.relname::text, CASE WHEN x.indisvalid THEN '' ELSE 'invalid' END
      FROM pg_index x JOIN pg_class i ON i.oid = x.indexrelid JOIN pg_class c ON c.oid = x.indrelid, ns
     WHERE c.relnamespace = ns.oid AND c.relname <> '_prisma_migrations'
  UNION ALL
    SELECT 'trigger', c.relname::text, g.tgname::text,
           CASE WHEN g.tgenabled <> 'D' AND f.proname = 'platform_reject_mutation' THEN '' ELSE 'disabled or wrong function' END
      FROM pg_trigger g JOIN pg_class c ON c.oid = g.tgrelid JOIN pg_proc f ON f.oid = g.tgfoid, ns
     WHERE c.relnamespace = ns.oid AND NOT g.tgisinternal
  UNION ALL
    SELECT 'column', c.relname::text, a.attname::text,
           format_type(a.atttypid, a.atttypmod) || '|' || left(a.attnotnull::text, 1) || '|' || left(a.atthasdef::text, 1)
      FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid, ns
     WHERE c.relnamespace = ns.oid AND c.relkind IN ('r', 'p') AND a.attnum > 0 AND NOT a.attisdropped
),
checked AS (
  SELECT e.*,
         -- "present": something with this name exists, even if it is in the wrong place or shape
         EXISTS (SELECT 1 FROM found f WHERE f.kind = e.kind AND f.name = e.name
                   AND (e.kind <> 'column' OR f.tbl = e.tbl)) AS present,
         EXISTS (SELECT 1 FROM found f WHERE f.kind = e.kind AND f.name = e.name AND f.tbl = e.tbl AND f.def = e.def) AS ok
    FROM expected e
),
unknown AS (
    SELECT f.kind || ' ' || f.name AS item FROM found f
     WHERE f.kind <> 'column' AND NOT EXISTS (SELECT 1 FROM expected e WHERE e.kind = f.kind AND e.name = f.name)
  UNION ALL
    SELECT 'schema ' || nspname FROM pg_namespace
     WHERE nspname <> 'public' AND nspname <> 'information_schema' AND nspname !~ '^pg_'
),
n AS (
  SELECT count(*) FILTER (WHERE phase = 'init') AS init_total,
         count(*) FILTER (WHERE phase = 'init' AND present) AS init_present,
         count(*) FILTER (WHERE phase = 'init' AND ok) AS init_ok,
         count(*) FILTER (WHERE phase = 'p5') AS p5_total,
         count(*) FILTER (WHERE phase = 'p5' AND present) AS p5_present,
         count(*) FILTER (WHERE phase = 'p5' AND ok) AS p5_ok,
         (SELECT count(*) FROM unknown) AS unknown_total
    FROM checked
)
SELECT CASE
         WHEN unknown_total > 0 THEN 'STOP'
         WHEN init_present = 0 AND p5_present = 0 THEN 'EMPTY'
         WHEN init_ok = init_total AND p5_present = 0 THEN 'INIT_ONLY'
         WHEN init_ok = init_total AND p5_ok = p5_total THEN 'INIT_AND_PHASE5'
         ELSE 'STOP'
       END AS schema_state,
       to_regclass('public._prisma_migrations') IS NOT NULL AS has_history_table,
       init_ok || '/' || init_total AS init_objects,
       p5_ok || '/' || p5_total AS phase5_objects,
       (SELECT string_agg(item, ', ' ORDER BY item) FROM unknown) AS unrecognized,
       (SELECT string_agg(phase || ' ' || kind || ' ' || name, ', ' ORDER BY phase, kind, name) FROM checked
         WHERE NOT ok AND (phase = 'init' OR p5_present > 0)) AS missing_or_wrong
  FROM n;
ROLLBACK;
```
| `schema_state` | Meaning |
|---|---|
| `EMPTY` | No application object in `public` and no other user schema |
| `INIT_ONLY` | Every object of `20261221000000_init` is there, and nothing of Phase 5 (the state before Phase 5) |
| `INIT_AND_PHASE5` | Every object of both migrations is there with the checked shape |
| `STOP` | Partial, altered or unrecognized. **Investigate by hand.** Do not apply, resolve or deploy anything |

The query checks names, tables, constraint kinds, index validity, trigger state and, for Phase 5 columns, type, nullability and whether a default exists. It does **not** check CHECK expressions, index columns, enum values, default values, function bodies or the columns of the first migration. The schema dump comparison in section B does.

### 2. Migration history
Only if `has_history_table` is true (this is Prisma's own table):
```sql
SELECT migration_name, finished_at IS NOT NULL AS finished, rolled_back_at IS NOT NULL AS rolled_back
FROM public._prisma_migrations ORDER BY started_at;
```

### 3. Decide
"Recorded" means a row with `finished` true and `rolled_back` false.

| `schema_state` | History | Do this |
|---|---|---|
| `EMPTY` | no table | Section A |
| `INIT_ONLY` | no table | Apply the Phase 5 file (below), run the detection again (it must say `INIT_AND_PHASE5`), then section B |
| `INIT_AND_PHASE5` | no table | Section B. Apply no file |
| `INIT_ONLY` | exactly the first migration recorded | `migrate status`, then `migrate deploy` if Phase 5 is the only pending migration. Do **not** use `psql` |
| `INIT_AND_PHASE5` | exactly both recorded | `migrate status`. Nothing to apply |
| `INIT_AND_PHASE5` | exactly the first migration recorded | Do **not** deploy. Run the comparisons in section B, then `resolve` only the Phase 5 migration |

**Everything else is `STOP`:** an empty history table, any unfinished or rolled-back row, an unknown or duplicate migration name, history that records a migration whose objects are absent, or `schema_state = STOP`.

## Phase 5 migration (`20261222000000_tenant_provisioning`)
Additive. Only for the `INIT_ONLY` with no history table case, once, from `backend/`:
```bash
psql "$DATABASE_URL_PLATFORM_MIGRATE" -v ON_ERROR_STOP=1 -1 -f prisma/platform/migrations/20261222000000_tenant_provisioning/migration.sql
```
Do this **before** section B, whose comparisons expect both migrations.
Tested on a populated copy of the Phase 4 schema (not on the original development database, which is not part of the repository). Its `tenants_live_requires_provisioned_chk` is `NOT VALID`: new writes are checked, old rows are not.

## Rules
1. **Never run `prisma migrate deploy` on a database that contains the tables but has no Prisma history**: baseline it first (it would try to `CREATE TABLE` again and record a failed migration).
2. **Never re-apply** a migration to a populated database. No destructive command is part of this procedure.
3. Baseline only after the database is proven to match the migration files.

## A. Fresh, empty database → use `migrate deploy`
```bash
export DATABASE_URL_PLATFORM_MIGRATE=postgresql://…/new_empty_db
npx prisma migrate deploy --config prisma.platform.config.ts
npx prisma migrate status  --config prisma.platform.config.ts
```
Expected: `_prisma_migrations` has a row per migration with `finished_at` set.

## B. Existing database created with psql → verify, then baseline
Take and restore-check the backup first (`DATABASE_HARDENING.md`, step 1). Run the blocks **separately**; do not paste them together.

**Compare** (the shadow database is **ERASED** by Prisma: create a new empty one for this and never point it at real data):
```bash
# 1. Live database vs the migration files (exit code 0 = no difference Prisma can see)
SHADOW_DATABASE_URL=postgresql://…/empty_shadow_db \
npx prisma migrate diff --from-migrations prisma/platform/migrations --to-config-datasource --exit-code --config prisma.platform.config.ts

# 2. Migration files vs schema.prisma
SHADOW_DATABASE_URL=postgresql://…/empty_shadow_db \
npx prisma migrate diff --from-migrations prisma/platform/migrations --to-schema prisma/platform/schema.prisma --exit-code --config prisma.platform.config.ts
```
Then run the **schema dump comparison** below.

**Stop here** unless both commands exit 0 **and** the dump comparison prints `IDENTICAL`.

**Record** each migration whose objects are really in the database and that is not already in the history. This runs no SQL from the file. Never record a migration that was not applied: it would be skipped forever.
```bash
npx prisma migrate resolve --applied 20261221000000_init --config prisma.platform.config.ts
```
```bash
npx prisma migrate resolve --applied 20261222000000_tenant_provisioning --config prisma.platform.config.ts
```
**Confirm:**
```bash
npx prisma migrate status --config prisma.platform.config.ts
```
Expected differences the diff may report and that must be reviewed by a human: partial unique indexes, CHECK constraints, triggers and functions are not modelled by `schema.prisma`; Prisma may propose to drop them. **Never apply a generated "fix" that drops them.**

### Required: schema dump comparison
`migrate diff` does **not** see triggers, functions or CHECK constraints: in the rehearsal it exited 0 with an audit trigger and a CHECK constraint missing. Build a reference database by applying both migration files with `psql` to an empty database, then compare:
```bash
set -o pipefail
dump() { pg_dump --schema-only --no-owner --no-privileges --schema=public --exclude-table=_prisma_migrations -d "$1" | grep -vE '^(--|\\(un)?restrict|$)'; }
dump "$REFERENCE_URL" > reference.sql && dump "$LIVE_URL" > live.sql && test -s reference.sql && test -s live.sql \
  && diff reference.sql live.sql && echo IDENTICAL
```
No `IDENTICAL` line means **not verified**, whether a dump failed or the schemas differ. (A plain `diff` of two failed dumps would show no difference.) Apply the reference files with `-v ON_ERROR_STOP=1`, use the same `pg_dump` for both, and investigate every difference. This comparison covers schema `public` only, not data, ownership or privileges.

## C. Tenant databases
Phase 5 provisioning uses `TenantMigrator`, and that is the only supported way to migrate tenant databases. How existing tenants receive later migrations is still open (`NEXT_STEPS.md`).

Moving tenants to Prisma Migrate is an idea, **not a procedure**: sections A and B name platform files and configuration and must not be run against a tenant database. Any future procedure must avoid mixing the two histories, and must revoke the tenant app role's access to `_prisma_migrations`, which default privileges would otherwise grant.
