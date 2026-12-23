# DATABASE_HARDENING.md — roles, privileges and PUBLIC CONNECT

## Status (2026-12-23)
| Level | State |
|---|---|
| Tenant database hardening and role separation | Implemented and verified |
| New volumes (`docker/postgres-init`, Compose) | Implemented; **verified in Docker** in the isolated Compose project `clinic-phase5-verify` |
| Existing database upgrade | Core commands rehearsed on an old-style replica with data; later additions are not (see *What has been rehearsed*) |
| Applied to your existing database | **No** (not accessed) |
| Verified against your existing database | **Not verified** |
| Backup and restore procedures | **Not fully rehearsed** |
| Production readiness | **Not claimed** |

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
`$ADMIN` = superuser URL without a database name, for example `postgresql://USER@HOST:5432`. Stop the API first (this also stops the provisioning worker). Run one command at a time and stop at the first failure. All these files hold sensitive data.

A full recovery needs **all five** items below. A check of the platform database alone does **not** verify the SaaS environment.

**1a. Global roles** (all roles, their attributes, memberships and password hashes):
```bash
pg_dumpall --globals-only -d "$ADMIN/postgres" -f globals.sql
```

**1b. Database owners and database-level privileges.** Save the output of the step 0 queries to a file. The restores below (`pg_restore` without `--create`) do not restore a database's owner or its `CONNECT` privileges.

**1c. Platform database:**
```bash
pg_dump -Fc -d "$ADMIN/clinic_platform" -f platform.dump
```

**1d. Every tenant database.** List the recorded ones and compare with what exists on the server:
```bash
psql "$ADMIN/clinic_platform" -Atc 'SELECT database_name, host, port FROM tenant_database_connections ORDER BY 1'
psql "$ADMIN/postgres" -Atc "SELECT datname FROM pg_database WHERE datname LIKE 'clinic\_t\_%' ORDER BY 1"
```
For **each** database in either list, on the server that hosts it:
```bash
pg_dump -Fc -d "$ADMIN/<tenant_db>" -f <tenant_db>.dump
```

**1e. `TENANT_DB_ENCRYPTION_KEY`** (and any `TENANT_DB_ENCRYPTION_KEYS_PREVIOUS`). No database dump contains it. Store a copy separately from the dumps. Without the matching key, the stored tenant credentials in a restored platform database cannot be decrypted. No command currently tests a saved key against a restored database.

#### Restore checks
A restore check proves that one dump file can be loaded into a throwaway database. It is **not** a production recovery: it does not show that the application can connect, that the databases are consistent with each other, or that the encryption key is right. Run it on the original server or a recovery server, in **one** Bash session, one block at a time, and read the output before continuing.

**Before a tenant check.** Take the database and role names from the platform database:
```bash
psql "$ADMIN/clinic_platform" -v ON_ERROR_STOP=1 -c 'SELECT database_name, owner_user, db_user FROM tenant_database_connections ORDER BY 1'
```
These must exist before restoring (recover missing roles first, see *Recovering global roles*):

| Item | Requirement |
|---|---|
| Tenant owner role (`owner_user`) | LOGIN, not superuser, no CREATEDB/CREATEROLE/REPLICATION; member of its app role; owns the database, the `tenant_meta` schema and the tables |
| Tenant app role (`db_user`) | LOGIN, not superuser, no CREATEDB/CREATEROLE/REPLICATION; data access only, `USAGE` on schema `public`, no `CREATE` |
| Database privileges | `CONNECT` for the app role (and the owner), none for `PUBLIC` |
| Schema `public` | owned by `pg_database_owner` (the PostgreSQL 15+ default) |

The dump restores ownership and grants **inside** the database when these roles exist. It does not restore the database's owner or `CONNECT` privileges.

**Step A, choose an unused name** (for the platform check, set `OWNER_ROLE` to the platform database's recorded owner and `DUMP=platform.dump`):
```bash
OWNER_ROLE='<owner_user of this tenant>'
DUMP='<tenant_db>.dump'
CHECK_DB="restore_check_$(date -u +%Y%m%d%H%M%S)_$RANDOM"
TOKEN="$CHECK_DB-$(openssl rand -hex 8)"
echo "$CHECK_DB $TOKEN"        # write both down
test "$(psql "$ADMIN/postgres" -v ON_ERROR_STOP=1 -Atc "SELECT count(*) FROM pg_database WHERE datname = '$CHECK_DB'")" = 0 && echo UNUSED
```
Continue only if it prints `UNUSED`.

**Step B, create and mark it.** `CREATE DATABASE` fails on an existing name and the chain stops there:
```bash
psql "$ADMIN/postgres" -v ON_ERROR_STOP=1 -c "CREATE DATABASE \"$CHECK_DB\" OWNER \"$OWNER_ROLE\" TEMPLATE template0" \
  && psql "$ADMIN/postgres" -v ON_ERROR_STOP=1 -c "COMMENT ON DATABASE \"$CHECK_DB\" IS '$TOKEN'" \
  && psql "$ADMIN/postgres" -v ON_ERROR_STOP=1 -c "REVOKE CONNECT ON DATABASE \"$CHECK_DB\" FROM PUBLIC" \
  && echo CREATED
```
Without `CREATED`, stop. Do not restore and do not drop anything; inspect by hand.

**Step C, restore and inspect.** `created_here` succeeds only for the database carrying this session's token:
```bash
created_here() { test -n "$CHECK_DB" && test -n "$TOKEN" && test "$(psql "$ADMIN/postgres" -v ON_ERROR_STOP=1 -Atc "SELECT shobj_description(oid, 'pg_database') FROM pg_database WHERE datname = '$CHECK_DB'")" = "$TOKEN"; }
created_here && pg_restore --exit-on-error -d "$ADMIN/$CHECK_DB" "$DUMP" && echo RESTORED
```
For a tenant:
```bash
psql "$ADMIN/$CHECK_DB" -v ON_ERROR_STOP=1 -c 'SELECT name FROM tenant_meta.migrations ORDER BY 1' \
  -c 'SELECT (SELECT count(*) FROM users) AS users, (SELECT count(*) FROM branches) AS branches' \
  -c "SELECT schemaname, tableowner, count(*) FROM pg_tables WHERE schemaname IN ('public', 'tenant_meta') GROUP BY 1, 2 ORDER BY 1, 2"
```
For the platform:
```bash
psql "$ADMIN/$CHECK_DB" -v ON_ERROR_STOP=1 -c 'SELECT count(*) FROM tenants'
```
Compare the results with the source database.

**Step D, cleanup (a separate, deliberate step).** Only after reviewing the results:
```bash
created_here && psql "$ADMIN/postgres" -v ON_ERROR_STOP=1 -c "DROP DATABASE \"$CHECK_DB\""
```
If this does nothing (for example in a new shell), do not force it: confirm by hand that the database is the one you created.

#### What has been rehearsed
| Procedure | State |
|---|---|
| Platform dump and restore into a new database | Rehearsed on a local replica in an earlier form (fixed name, no guards). The current guarded steps are **not rehearsed** |
| Global roles dump (1a) and role recovery | Documented, **not rehearsed** |
| Tenant dumps and guarded tenant restore check | Documented, **not rehearsed** |
| Encryption key recovery | Documented, **not rehearsed** |
| Rollback from backup (below) | Documented, **not rehearsed** |
| Any of the above on the owner's environment | **Not verified** |

### Recovering global roles
Documented only; **not rehearsed**. Restoring roles needs a superuser.

`globals.sql` contains password verifiers, role attributes, memberships and role settings. Protect it like a password store. **Never run it as it is against a live server:** a `CREATE ROLE` for an existing role fails, but the following `ALTER ROLE` and `GRANT` statements still change that role's attributes, password and memberships, and without fail-fast `psql` carries on.

- **Full loss:** recover on a controlled recovery server that no application can reach. Read the whole file first and remove the statements for roles that server already has (at least its bootstrap superuser) and anything you do not want restored. Apply the reviewed copy with `psql -v ON_ERROR_STOP=1`. After an error, find the cause before repeating; do not switch fail-fast off.
- **One or a few missing roles on an existing server:** copy only their `CREATE ROLE`, `ALTER ROLE` and membership `GRANT` statements into a new file, have it reviewed, and apply it with `psql -v ON_ERROR_STOP=1`. Change no role that already exists.

Keep the original password verifiers: the platform database holds each tenant's passwords (encrypted), and no command re-applies them to activated tenants.

**Before any application service starts**, verify attributes and memberships with the queries in step 2 (add the tenant role names), and re-apply database owners and `CONNECT` privileges from 1b.

### 2. Create the roles
| Role | Login | Superuser | CreateDB | CreateRole | Replication, BypassRLS | May be a member of |
|---|---|---|---|---|---|---|
| `clinic_api` | yes | no | no | no | no | nothing |
| `clinic_migrator` | yes | no | no | no | no | nothing |
| `clinic_provisioner` | yes | no | yes | yes | no | only `clinic_t_*` roles it created |
| `clinic_admin` | yes | **yes** | — | — | — | Compose's bootstrap account. Do not create it elsewhere; use your existing superuser for maintenance |

A role with the right **name** is not enough. Check what already exists (read-only):
```sql
SELECT rolname, rolcanlogin, rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls
FROM pg_roles WHERE rolname IN ('clinic_api', 'clinic_migrator', 'clinic_provisioner');
SELECT m.rolname AS member, g.rolname AS member_of
FROM pg_auth_members a JOIN pg_roles m ON m.oid = a.member JOIN pg_roles g ON g.oid = a.roleid
WHERE m.rolname IN ('clinic_api', 'clinic_migrator', 'clinic_provisioner')
   OR g.rolname IN ('clinic_api', 'clinic_migrator', 'clinic_provisioner');
```
Reuse a role only if its attributes match the table, it has no other membership, no unexpected role is a member **of** it, and you know what it already owns and may access (step 0). Otherwise **stop** and decide what to do; do not alter a role that something else may depend on. The provided scripts check only some of this.

Create only the roles that are missing, one command each. None of these grants superuser or any membership:
```bash
psql "$ADMIN/clinic_platform" -v ON_ERROR_STOP=1 -c "CREATE ROLE clinic_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS"
psql "$ADMIN/clinic_platform" -v ON_ERROR_STOP=1 -c "CREATE ROLE clinic_api LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS"
psql "$ADMIN/clinic_platform" -v ON_ERROR_STOP=1 -c "CREATE ROLE clinic_provisioner LOGIN NOSUPERUSER CREATEDB CREATEROLE NOREPLICATION NOBYPASSRLS"
psql "$ADMIN/clinic_platform"      # then \password for each role you created
```
If tenants were already provisioned with a different provisioning role, keep using that role (it holds the rights over their databases), check it against the `clinic_provisioner` row, and put its name in place of `clinic_provisioner` below.

### 3. Split ownership, grant, harden
**First** bring the platform schema up to date **as the current owner**, choosing the method from the table in `PRISMA_MIGRATION_BASELINE.md` (*Which method applies*). The method depends on whether the database has Prisma history; using the wrong one can make a migration run twice. The API of this version needs the Phase 5 columns and table. Then run these commands, from the repository root, in order.
```bash
psql "$ADMIN/clinic_platform" -v ON_ERROR_STOP=1 -v migrator=clinic_migrator -v api=clinic_api -f docker/postgres-hardening/split-platform-roles.sql \
  && psql "$ADMIN/clinic_platform" -v ON_ERROR_STOP=1 -c "SELECT set_config('app.runtime_role','clinic_api',false)" -f backend/prisma/platform/security/runtime-grants.sql \
  && psql "$ADMIN/clinic_platform" -v ON_ERROR_STOP=1 -v db=clinic_platform -v roles=clinic_api,clinic_migrator -f docker/postgres-hardening/harden-connect.sql \
  && psql "$ADMIN/postgres" -v ON_ERROR_STOP=1 -v db=postgres -v roles=clinic_provisioner -f docker/postgres-hardening/harden-connect.sql \
  && echo DONE
```
The chain stops at the first failure; without `DONE`, find out which step failed before going on.

Keep `-v ON_ERROR_STOP=1` on every command that runs a file: `runtime-grants.sql` does not set it itself, and without it `psql` reports success after a failure. Add your backup/monitoring roles to `roles=`.

Compose volume: replace `psql "$ADMIN/<db>"` with `docker compose exec -T postgres psql -U clinic_admin -d <db>` (keep every `-v` option, including `ON_ERROR_STOP=1`), and feed files on stdin (`< file.sql`). For the grants: `(echo "SELECT set_config('app.runtime_role','clinic_api',false);"; cat backend/prisma/platform/security/runtime-grants.sql) | docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U clinic_admin -d clinic_platform`. Set the passwords to the values in `.env`. **These Compose forms of the existing-database upgrade are not verified.**

### 4. Reconfigure and verify
`DATABASE_URL_PLATFORM` = `clinic_api`; `DATABASE_URL_PLATFORM_MIGRATE` = `clinic_migrator` (migration job only); `TENANT_DB_ADMIN_URL` = `clinic_provisioner` on `postgres`.
```sql
SELECT r, has_database_privilege(r, 'clinic_platform', 'CONNECT') AS platform, has_database_privilege(r, 'postgres', 'CONNECT') AS maintenance
FROM unnest(ARRAY['clinic_api','clinic_migrator','clinic_provisioner', '<a tenant app role>']) r;
```
Expect `t f`, `t f`, `f t`, `f f` (leave out the tenant role if no tenant exists yet). Then start the API, sign in, and provision a test tenant.

### Rollback
**Database `CONNECT` only:** `GRANT CONNECT ON DATABASE <db> TO PUBLIC;` restores PostgreSQL's default. It also lets tenant roles connect to that database again.

**Ownership and schema changes:** this project has no script that reverses the role split or the Phase 5 migration. The only documented way back is the **verified backup from step 1**.

- **It loses data.** Everything written after the dump is gone from the restored platform database. Tenants provisioned after the dump would still have databases and roles on the server, but the restored platform would not know them or hold their credentials.
- Do not drop or overwrite the current database. Keep it, restore `platform.dump` into a **new**, uniquely named database using steps A to C of the restore check (and no cleanup), give that database the owner and `CONNECT` privileges recorded in 1b, and point the application at it.
- A dump taken before the upgrade has the old schema and ownership. Run it with the application version you used then: this version needs the Phase 5 schema, and in production refuses an owner role.
- Roles created in step 2 and hardening of `postgres` are not undone by restoring a database.

This rollback has not been rehearsed. Test it on a copy before relying on it.

## After every platform migration
Compose's `migrate` service runs `prisma migrate deploy` and then the grants. By hand (from `backend/`):
```bash
DATABASE_URL_PLATFORM_MIGRATE=... node tools/apply-runtime-grants.mjs
```
New tables are not readable by the API until this runs. A database built with psql must be baselined first (`PRISMA_MIGRATION_BASELINE.md`); until then `migrate` fails before the grants, so apply them by hand.

## Verification history
### 2026-12-23 — isolated Docker Compose, new volume (`clinic-phase5-verify`; not your database)
- Built and started; PostgreSQL 16, Redis 7 and the backend healthy.
- Platform migrations completed; runtime privileges applied to `clinic_api`.
- Role separation and database `CONNECT` restrictions verified.
- Redis `maxmemory-policy` = `noeviction`.
- A real tenant was provisioned: `pending → db_created → migrated → seeded → admin_created → activated`.
- Tenant credentials were encrypted; the tenant database and tenant-specific roles were verified.
- The original database was not used or modified.

### 2026-12-23 — role split (local replicas, not your database)
- Fresh cluster with the real init script: `clinic_api` and `clinic_migrator` have no administrative attribute; the CONNECT matrix matched the table above for those roles, the provisioner and a real tenant's owner and app roles.
- API in production mode: refused as superuser and as migration role; as `clinic_api` provisioned a tenant to `active`.
- Old-style database with data: backup restored; split run twice; grants and hardening applied; rows kept; a new tenant provisioned to `active`; its app role denied on platform and `postgres`.

### 2026-12-22 — first hardening rehearsal (before the role split)
- Before: ACL `NULL`; API role and tenant role could connect.
- Run by a non-owner: refused. Run with a connected role omitted: refused, ACL unchanged.
- After (run twice): `{=T/…,…=CTc/…,rh_api=c/…}`; API role connects, tenant role denied.
- Built API as a non-owner role with a separate provisioning role, platform and `postgres` hardened: a tenant was provisioned to `active`; its owner and app roles had CONNECT = f on platform and `postgres`, t on their own database.


### 2026-12-23 — Part 2 (substitute verification, not Docker)
- Fresh disposable cluster, init script run by BusyBox `sh`: the three service roles have no superuser or replication; only `clinic_provisioner` has CREATEDB/CREATEROLE; `PUBLIC` has no CONNECT on `clinic_platform` or `postgres`.
- Exact `migrate` image command (`prisma migrate deploy` as `clinic_migrator`, then grants), run twice; pruned runtime folder started as `clinic_api`, `/health` 200; a tenant was provisioned to `active`; CONNECT matrix as in the role table.
- Docker runtime was blocked at the time of this run (image registries did not resolve). Superseded by the isolated Docker Compose verification above.

## Remaining
- The owner's existing database has not been accessed or modified; hardening is not applied or verified there.
- Backup and restore procedures have not been fully rehearsed.
- `template1` still allows PUBLIC CONNECT (holds no application data; left unchanged).
- The Compose files send passwords through environment variables; use a secret store in production. TLS between services is not configured.
