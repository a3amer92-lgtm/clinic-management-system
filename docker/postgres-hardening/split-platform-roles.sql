-- For an EXISTING platform database: hands ownership to the migration role so the API can run unprivileged.
-- Changes ownership and grants only; no data or structure is changed. One transaction, safe to run again.
-- Create both roles first (LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION; set passwords with \password).
--
--   psql "<superuser URL of the platform database>" -v migrator=clinic_migrator -v api=clinic_api -f split-platform-roles.sql
--
-- Afterwards apply backend/prisma/platform/security/runtime-grants.sql, then harden-connect.sql.
\set ON_ERROR_STOP on
BEGIN;
SELECT set_config('split.migrator', :'migrator', true), set_config('split.api', :'api', true) \g /dev/null
DO $$
DECLARE
  mig text := current_setting('split.migrator');
  api text := current_setting('split.api');
  r text;
  o record;
BEGIN
  IF NOT (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) THEN RAISE EXCEPTION 'run this as a superuser'; END IF;
  IF mig = api THEN RAISE EXCEPTION 'the migration and API roles must be different'; END IF;
  FOREACH r IN ARRAY ARRAY[mig, api] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN RAISE EXCEPTION 'role "%" does not exist', r; END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE pg_has_role(r, oid, 'MEMBER') AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)) THEN
      RAISE EXCEPTION 'role "%" holds administrative attributes', r;
    END IF;
  END LOOP;
  IF to_regclass('public.tenants') IS NULL THEN RAISE EXCEPTION '"%" is not the platform database (no tenants table)', current_database(); END IF;

  EXECUTE format('ALTER DATABASE %I OWNER TO %I', current_database(), mig);
  REVOKE CREATE ON SCHEMA public FROM PUBLIC;
  EXECUTE format('GRANT USAGE, CREATE ON SCHEMA public TO %I', mig);
  -- Indexes and owned sequences follow their table.
  FOR o IN SELECT c.oid::regclass AS name FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p', 'v', 'm') LOOP
    EXECUTE format('ALTER TABLE %s OWNER TO %I', o.name, mig);
  END LOOP;
  FOR o IN SELECT t.oid::regtype AS name FROM pg_type t WHERE t.typnamespace = 'public'::regnamespace AND t.typtype IN ('e', 'd') LOOP
    EXECUTE format('ALTER TYPE %s OWNER TO %I', o.name, mig);
  END LOOP;
  FOR o IN SELECT p.oid::regprocedure AS name FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
            AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e') LOOP
    EXECUTE format('ALTER ROUTINE %s OWNER TO %I', o.name, mig);
  END LOOP;
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO %I, %I', current_database(), mig, api);
END $$;
COMMIT;
SELECT tableowner, count(*) AS tables FROM pg_tables WHERE schemaname = 'public' GROUP BY 1;
