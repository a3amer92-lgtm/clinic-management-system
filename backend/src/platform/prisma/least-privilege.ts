import pg from 'pg';

/**
 * Production start-up check: the API's platform role must hold no administrative attribute (directly or through
 * membership) and must not own platform tables (that is the migration role). Fails closed; never prints the URL.
 */
export async function assertLeastPrivilege(connectionString: string): Promise<void> {
  const client = new pg.Client({ connectionString, connectionTimeoutMillis: 10_000, statement_timeout: 10_000, application_name: 'privilege-check' });
  let problems: string[];
  try {
    await client.connect();
    const r = await client.query(`
      SELECT EXISTS (SELECT 1 FROM pg_roles WHERE pg_has_role(current_user, oid, 'MEMBER')
                       AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls
                            OR rolname IN ('pg_read_all_data', 'pg_write_all_data', 'pg_execute_server_program', 'pg_read_server_files', 'pg_write_server_files'))) AS admin,
             EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND pg_has_role(current_user, tableowner, 'MEMBER')) AS owner`);
    problems = [r.rows[0].admin && 'it has administrative privileges', r.rows[0].owner && 'it owns platform tables'].filter((p): p is string => !!p);
  } catch (err) {
    throw new Error(`Cannot verify the platform database role (${(err as { code?: string }).code ?? 'UNKNOWN'})`);
  } finally {
    await client.end().catch(() => undefined);
  }
  if (problems.length) {
    throw new Error(`DATABASE_URL_PLATFORM uses an unsafe role: ${problems.join(' and ')}. Use the unprivileged API role (docs/saas/DATABASE_HARDENING.md).`);
  }
}
