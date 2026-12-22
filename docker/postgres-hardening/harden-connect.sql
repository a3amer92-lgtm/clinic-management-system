-- Removes PUBLIC CONNECT from one database of an EXISTING PostgreSQL server, keeping the named roles.
-- Changes database privileges only: no data, schema, role or migration is touched. Safe to run again.
--
--   psql "<owner or superuser URL>" -v db=clinic_platform -v roles=role1,role2 -f harden-connect.sql
--
-- `roles` = every role that must still connect (API, migrations, backup, monitoring). Undo:
--   GRANT CONNECT ON DATABASE <db> TO PUBLIC;
\set ON_ERROR_STOP on
BEGIN;
SELECT set_config('harden.db', :'db', true), set_config('harden.roles', :'roles', true) \g /dev/null
DO $$
DECLARE
  target text := current_setting('harden.db');
  keep text[] := string_to_array(replace(current_setting('harden.roles'), ' ', ''), ',');
  owner_oid oid;
  r text;
  others text;
BEGIN
  SELECT datdba INTO owner_oid FROM pg_database WHERE datname = target;
  IF NOT FOUND THEN RAISE EXCEPTION 'database "%" does not exist', target; END IF;
  IF NOT pg_has_role(current_user, owner_oid, 'USAGE') THEN
    RAISE EXCEPTION '"%" is neither the owner of "%" nor a superuser; the REVOKE would silently do nothing', current_user, target;
  END IF;
  FOREACH r IN ARRAY keep LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN RAISE EXCEPTION 'role "%" does not exist', r; END IF;
  END LOOP;
  -- Do not lock out a client that is connected right now and was not listed.
  SELECT string_agg(DISTINCT a.usename, ', ') INTO others
    FROM pg_stat_activity a JOIN pg_roles p ON p.rolname = a.usename
   WHERE a.datname = target AND a.usename <> ALL (keep) AND NOT p.rolsuper AND p.oid <> owner_oid;
  IF others IS NOT NULL THEN RAISE EXCEPTION 'connected roles missing from the keep list: %', others; END IF;

  FOREACH r IN ARRAY keep LOOP EXECUTE format('GRANT CONNECT ON DATABASE %I TO %I', target, r); END LOOP;
  EXECUTE format('REVOKE CONNECT ON DATABASE %I FROM PUBLIC', target);

  IF EXISTS (SELECT 1 FROM pg_database d, aclexplode(coalesce(d.datacl, acldefault('d', d.datdba))) x
              WHERE d.datname = target AND x.grantee = 0 AND x.privilege_type = 'CONNECT') THEN
    RAISE EXCEPTION 'PUBLIC still has CONNECT on "%" (granted by another role)', target;
  END IF;
END $$;
COMMIT;
SELECT datname, pg_get_userbyid(datdba) AS owner, datacl FROM pg_database WHERE datname = :'db';
