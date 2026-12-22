import pg from 'pg';

const REQUIRED = {
  table: ['branches', 'users', 'user_branch_access', 'roles', 'permissions', 'role_permissions', 'user_roles', 'role_screens',
    'sessions', 'password_reset_tokens', 'audit_logs', 'settings', 'document_counters'],
  constraint: ['branches_code_chk', 'users_username_chk', 'users_max_discount_chk', 'users_counters_chk', 'roles_name_chk', 'permissions_key_chk',
    'role_screens_path_chk', 'sessions_expiry_chk', 'audit_logs_action_chk', 'settings_key_chk', 'document_counters_chk'],
  trigger: ['audit_logs_append_only', 'roles_protect_system', 'users_main_branch_access_chk', 'user_branch_access_main_chk'],
  function: ['next_document_number', 'bump_document_counter_to'],
} as const;

/** Returns `kind:name` for every required object missing from a migrated tenant database. */
export async function missingSchemaObjects(ownerUrl: string, timeoutMs: number): Promise<string[]> {
  const client = new pg.Client({ connectionString: ownerUrl, statement_timeout: timeoutMs, connectionTimeoutMillis: timeoutMs, application_name: 'tenant-verify' });
  await client.connect();
  try {
    const found = async (sql: string) => new Set((await client.query(sql)).rows.map((r) => r.n as string));
    const present = {
      table: await found(`SELECT tablename AS n FROM pg_tables WHERE schemaname = 'public'`),
      constraint: await found(`SELECT conname AS n FROM pg_constraint WHERE connamespace = 'public'::regnamespace`),
      trigger: await found(`SELECT tgname AS n FROM pg_trigger WHERE NOT tgisinternal`),
      function: await found(`SELECT proname AS n FROM pg_proc WHERE pronamespace = 'public'::regnamespace`),
    };
    return (Object.keys(REQUIRED) as (keyof typeof REQUIRED)[]).flatMap((kind) => REQUIRED[kind].filter((n) => !present[kind].has(n)).map((n) => `${kind}:${n}`));
  } finally {
    await client.end();
  }
}
