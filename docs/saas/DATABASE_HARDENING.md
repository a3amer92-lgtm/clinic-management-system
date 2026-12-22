# DATABASE_HARDENING.md — roles, privileges and PUBLIC CONNECT

## Status (2026-12-23)
| Level | State |
|---|---|
| Tenant databases | Implemented, verified by tests |
| New volumes (`docker/postgres-init`, Compose) | Implemented; init script and result verified on a fresh local PostgreSQL 16 cluster; **not verified in Docker** |
| Existing database upgrade | Procedure rehearsed on an old-style replica with data |
| Applied to your existing database | **No — Blocked** (no access) |
| Verified against your existing database | **Not verified** |

`docker/postgres-init` does **not** run on a volume that already holds data.

## Databases and roles
| Database | Name | Used by |
|---|---|---|
| Platform | the one in `DATABASE_URL_PLATFORM` (`clinic_platform` in Compose and the examples) | API, migrations |
| Maintenance | `postgres` | provisioning connection (`TENANT_DB_ADMIN_URL`) |
| Tenants | `clinic_t_<12 hex>` | that tenant's own roles |

| Role | Attributes | Purpose | CONNECT: platform / postgres / own tenant |
|---|---|---|---|
| `clinic_api` | none | running API: SELECT/INSERT/UPDATE/DELETE; history tables insert/read only | yes / no / – |
| `clinic_migrator` | none | owns the platform database; migrations only | yes / no / – |
| `clinic_provisioner` | CREATEDB, CREATEROLE | creates tenant databases and roles | no / yes / – |
| `clinic_t_*_owner` | none | owns one tenant database; tenant migrations | no / no / yes |
| `clinic_t_*_app` | none | tenant runtime | no / no / yes |
| `clinic_admin` | **superuser** | bootstrap and manual maintenance only; no service uses it | superuser |

The API refuses to start with `NODE_ENV=production` if its platform role has administrative attributes (directly or by membership) or owns platform tables. **A production deployment that connects as the owner will not start after this update until the split below is done.**

## Upgrading an existing database
Do the steps in order, with the API stopped. Run them yourself; none has been run on your database.

### 0. Inspect (read-only)
```sql
SELECT datname, pg_get_userbyid(datdba) AS owner, coalesce(datacl::text, 'NULL = PUBLIC may CONNECT') AS acl FROM pg_database;
SELECT rolname, rolsuper, rolcreatedb, rolcreaterole, rolcanlogin FROM pg_roles WHERE rolname NOT LIKE 'pg\_%';
SELECT usename, datname, application_name FROM pg_stat_activity WHERE datname IS NOT NULL;
```
In `datacl`, an entry starting with `=` is PUBLIC; `c` after it means CONNECT. List every backup or monitoring role that must keep access. If your platform database has another name, use it below instead of `clinic_platform`.

### 1. Backup and prove it restores
`$ADMIN` = superuser URL without a database name, for example `postgresql://USER@HOST:5432`.
```bash
pg_dumpall --globals-only -d "$ADMIN/postgres" -f globals.sql          # roles (contains password hashes: protect it)
pg_dump -Fc -d "$ADMIN/clinic_platform" -f platform.dump
psql "$ADMIN/postgres" -c 'CREATE DATABASE restore_check'
pg_restore --exit-on-error -d "$ADMIN/restore_check" platform.dump
psql "$ADMIN/restore_check" -c 'SELECT count(*) FROM tenants'          # compare with the original
psql "$ADMIN/postgres" -c 'DROP DATABASE restore_check'
```
Stop if any command fails. Tenant databases are not changed by this procedure.

### 2. Create the roles (skip any that exist)
```bash
psql "$ADMIN/clinic_platform" -v ON_ERROR_STOP=1 \
  -c "CREATE ROLE clinic_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION" \
  -c "CREATE ROLE clinic_api LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION" \
  -c "CREATE ROLE clinic_provisioner LOGIN NOSUPERUSER CREATEDB CREATEROLE NOREPLICATION"
psql "$ADMIN/clinic_platform"      # then: \password clinic_migrator  \password clinic_api  \password clinic_provisioner
```
If tenants were already provisioned with a different provisioning role, keep using that role: it holds the rights over their databases.

### 3. Split ownership, grant, harden
```bash
psql "$ADMIN/clinic_platform" -v migrator=clinic_migrator -v api=clinic_api -f docker/postgres-hardening/split-platform-roles.sql
psql "$ADMIN/clinic_platform" -v ON_ERROR_STOP=1 -c "SELECT set_config('app.runtime_role','clinic_api',false)" -f backend/prisma/platform/security/runtime-grants.sql
psql "$ADMIN/clinic_platform" -v db=clinic_platform -v roles=clinic_api,clinic_migrator -f docker/postgres-hardening/harden-connect.sql
psql "$ADMIN/postgres" -v db=postgres -v roles=clinic_provisioner -f docker/postgres-hardening/harden-connect.sql
```
Always pass `-v ON_ERROR_STOP=1` with `runtime-grants.sql`: without it `psql` reports success after a failure. Add your backup/monitoring roles to `roles=`.

Compose volume: replace `psql "$ADMIN/<db>"` with `docker compose exec -T postgres psql -U clinic_admin -d <db>`, and feed files on stdin (`< file.sql`). For the grants: `(echo "SELECT set_config('app.runtime_role','clinic_api',false);"; cat backend/prisma/platform/security/runtime-grants.sql) | docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U clinic_admin -d clinic_platform`. Set the passwords to the values in `.env`. **The Compose forms are not verified** (no Docker daemon).

### 4. Reconfigure and verify
`DATABASE_URL_PLATFORM` = `clinic_api`; `DATABASE_URL_PLATFORM_MIGRATE` = `clinic_migrator` (migration job only); `TENANT_DB_ADMIN_URL` = `clinic_provisioner` on `postgres`.
```sql
SELECT r, has_database_privilege(r, 'clinic_platform', 'CONNECT') AS platform, has_database_privilege(r, 'postgres', 'CONNECT') AS maintenance
FROM unnest(ARRAY['clinic_api','clinic_migrator','clinic_provisioner', '<a tenant app role>']) r;
```
Expect `t f`, `t f`, `f t`, `f f`. Then start the API, sign in, and provision a test tenant.

Undo CONNECT: `GRANT CONNECT ON DATABASE <db> TO PUBLIC;`. Undo ownership: restore from step 1, or `ALTER ... OWNER TO` the previous owner.

## After every platform migration
Compose's `migrate` service runs `prisma migrate deploy` and then the grants. By hand (from `backend/`):
```bash
DATABASE_URL_PLATFORM_MIGRATE=... node tools/apply-runtime-grants.mjs
```
New tables are not readable by the API until this runs. A database built with psql must be baselined first (`PRISMA_MIGRATION_BASELINE.md`); until then `migrate` fails before the grants, so apply them by hand.

## Verification history
### 2026-12-23 — role split (local replicas, not your database)
- Fresh cluster with the real init script: `clinic_api` and `clinic_migrator` have no administrative attribute; the CONNECT matrix matched the table above for those roles, the provisioner and a real tenant's owner and app roles.
- API in production mode: refused as superuser and as migration role; as `clinic_api` provisioned a tenant to `active`.
- Old-style database with data: backup restored; split run twice; grants and hardening applied; rows kept; a new tenant provisioned to `active`; its app role denied on platform and `postgres`.

### 2026-12-22 — first hardening rehearsal (before the role split)
- Before: ACL `NULL`; API role and tenant role could connect.
- Run by a non-owner: refused. Run with a connected role omitted: refused, ACL unchanged.
- After (run twice): `{=T/…,…=CTc/…,rh_api=c/…}`; API role connects, tenant role denied.
- Built API as a non-owner role with a separate provisioning role, platform and `postgres` hardened: a tenant was provisioned to `active`; its owner and app roles had CONNECT = f on platform and `postgres`, t on their own database.


## Remaining
- Nothing has been applied to or verified on the owner's database; Docker is not verified.
- `template1` still allows PUBLIC CONNECT (holds no application data; left unchanged).
- The Compose files send passwords through environment variables; use a secret store in production. TLS between services is not configured.
