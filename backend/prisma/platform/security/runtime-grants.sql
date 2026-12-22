-- Privileges of the platform API role: data access only. Idempotent; run after EVERY platform migration,
-- by the owner of the platform tables (the migration role) or a superuser, with the session setting
-- app.runtime_role naming the API role.
DO $$
DECLARE
  api text := current_setting('app.runtime_role');
  t text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api) THEN RAISE EXCEPTION 'role "%" does not exist', api; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE pg_has_role(api, oid, 'MEMBER') AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)) THEN
    RAISE EXCEPTION 'role "%" holds administrative attributes; it cannot be the API role', api;
  END IF;
  -- A GRANT by a non-owner only warns, so check first.
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND NOT pg_has_role(current_user, tableowner, 'USAGE')) THEN
    RAISE EXCEPTION '"%" does not own every platform table', current_user;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND pg_has_role(api, tableowner, 'MEMBER')) THEN
    RAISE EXCEPTION 'role "%" owns platform tables (directly or by membership)', api;
  END IF;

  EXECUTE format('GRANT CONNECT ON DATABASE %I TO %I', current_database(), api);
  EXECUTE format('GRANT USAGE ON SCHEMA public TO %I', api);
  EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', api);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO %I', api);
  -- History tables: insert and read only (triggers also reject changes).
  FOREACH t IN ARRAY ARRAY['platform_audit_logs', 'subscription_events', 'tenant_provisioning_events'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN EXECUTE format('REVOKE UPDATE, DELETE ON public.%I FROM %I', t, api); END IF;
  END LOOP;
  IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
    EXECUTE format('REVOKE ALL ON public._prisma_migrations FROM %I', api);
  END IF;
END $$;
