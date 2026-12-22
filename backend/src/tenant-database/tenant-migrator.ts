import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';
import { scrubSecrets } from '../core/logging/sanitize.js';

export type MigrationErrorCode = 'INVALID_NAME' | 'EMPTY_MIGRATION' | 'CHECKSUM_MISMATCH' | 'UNKNOWN_APPLIED' | 'OUT_OF_ORDER' | 'MIGRATION_FAILED';

export class TenantMigrationError extends Error {
  constructor(readonly code: MigrationErrorCode, message: string, readonly migration?: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'TenantMigrationError';
  }
}

export interface LocalMigration { name: string; sql: string; checksum: string }
export interface MigrationReport { applied: string[]; alreadyApplied: string[] }
export interface MigrationStatus { applied: string[]; pending: string[] }

const NAME_RE = /^\d{14}_[a-z0-9_]+$/;
/** Session-level advisory lock key: serialises concurrent migrators on the same tenant database. */
const LOCK_KEY = 726_195_001;

/**
 * Applies the ordered SQL files in `prisma/tenant/migrations/<14-digit timestamp>_<name>/migration.sql`
 * (the same layout Prisma Migrate uses) to ONE tenant database.
 *
 *  - Each migration runs in its own transaction together with its bookkeeping row: all-or-nothing.
 *  - Applied migrations are recorded in `tenant_meta.migrations` with a SHA-256 checksum and are never re-run.
 *  - An edited migration file (checksum mismatch), a database containing migrations this code does not know,
 *    or an un-applied migration older than an applied one aborts BEFORE anything is changed.
 *  - Bookkeeping lives in a separate schema the runtime role cannot read, so application code cannot rewrite history.
 *  - Not recorded in Prisma's `_prisma_migrations`. To adopt `prisma migrate deploy` later, baseline each tenant with
 *    `prisma migrate resolve --applied <name>` after a clean `migrate diff` (see docs/saas/PRISMA_MIGRATION_BASELINE.md).
 */
export class TenantMigrator {
  constructor(
    private readonly migrationsDir: string = join(process.cwd(), 'prisma', 'tenant', 'migrations'),
    private readonly options: { statementTimeoutMs?: number } = {},
  ) {}

  listLocal(): LocalMigration[] {
    const names = readdirSync(this.migrationsDir).filter((n) => statSync(join(this.migrationsDir, n)).isDirectory()).sort();
    return names.map((name) => {
      if (!NAME_RE.test(name)) throw new TenantMigrationError('INVALID_NAME', `Invalid migration folder name "${name}" (expected 14-digit timestamp + snake_case)`, name);
      const sql = readFileSync(join(this.migrationsDir, name, 'migration.sql'), 'utf8');
      if (!sql.trim()) throw new TenantMigrationError('EMPTY_MIGRATION', `Migration ${name} is empty`, name);
      return { name, sql, checksum: createHash('sha256').update(sql).digest('hex') };
    });
  }

  async status(connectionString: string): Promise<MigrationStatus> {
    const local = this.listLocal();
    const client = await this.connect(connectionString);
    try {
      const applied = await this.readApplied(client, false);
      return { applied: [...applied.keys()], pending: local.filter((m) => !applied.has(m.name)).map((m) => m.name) };
    } finally {
      await client.end();
    }
  }

  async migrate(connectionString: string): Promise<MigrationReport> {
    const local = this.listLocal();
    const client = await this.connect(connectionString);
    try {
      await client.query('SELECT pg_advisory_lock($1)', [LOCK_KEY]);
      try {
        const applied = await this.readApplied(client, true);
        this.validate(local, applied);
        const report: MigrationReport = { applied: [], alreadyApplied: [...applied.keys()] };
        for (const m of local.filter((x) => !applied.has(x.name))) {
          const started = Date.now();
          try {
            await client.query('BEGIN');
            await client.query(m.sql);
            await client.query('INSERT INTO tenant_meta.migrations (name, checksum, execution_ms) VALUES ($1, $2, $3)', [m.name, m.checksum, Date.now() - started]);
            await client.query('COMMIT');
          } catch (err) {
            await client.query('ROLLBACK').catch(() => undefined);
            throw new TenantMigrationError('MIGRATION_FAILED', `Migration ${m.name} failed and was rolled back: ${scrubSecrets(err instanceof Error ? err.message : String(err))}`, m.name, { cause: err });
          }
          report.applied.push(m.name);
        }
        return report;
      } finally {
        await client.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]).catch(() => undefined);
      }
    } finally {
      await client.end();
    }
  }

  private validate(local: LocalMigration[], applied: Map<string, string>): void {
    const byName = new Map(local.map((m) => [m.name, m]));
    for (const [name, checksum] of applied) {
      const l = byName.get(name);
      if (!l) throw new TenantMigrationError('UNKNOWN_APPLIED', `Database has migration ${name} that this code version does not contain (database is newer than the code)`, name);
      if (l.checksum !== checksum) throw new TenantMigrationError('CHECKSUM_MISMATCH', `Migration ${name} was modified after it was applied`, name);
    }
    const lastApplied = [...applied.keys()].sort().at(-1);
    if (lastApplied) {
      const late = local.find((m) => !applied.has(m.name) && m.name < lastApplied);
      if (late) throw new TenantMigrationError('OUT_OF_ORDER', `Migration ${late.name} is not applied but a later one is`, late.name);
    }
  }

  private async connect(connectionString: string): Promise<pg.Client> {
    const t = this.options.statementTimeoutMs;
    const client = new pg.Client({
      connectionString, application_name: 'tenant-migrator',
      ...(t ? { statement_timeout: t, query_timeout: t + 1000, connectionTimeoutMillis: t } : {}),
    });
    try {
      await client.connect();
    } catch (err) {
      throw new Error(`Cannot connect to tenant database: ${scrubSecrets(err instanceof Error ? err.message : String(err))}`, { cause: err });
    }
    return client;
  }

  private async readApplied(client: pg.Client, create: boolean): Promise<Map<string, string>> {
    if (create) {
      await client.query('CREATE SCHEMA IF NOT EXISTS tenant_meta');
      await client.query(`CREATE TABLE IF NOT EXISTS tenant_meta.migrations (
        name text PRIMARY KEY, checksum char(64) NOT NULL, applied_at timestamptz NOT NULL DEFAULT now(), execution_ms integer NOT NULL)`);
    } else if ((await client.query("SELECT to_regclass('tenant_meta.migrations') AS t")).rows[0].t === null) {
      return new Map();
    }
    const rows = (await client.query('SELECT name, checksum FROM tenant_meta.migrations ORDER BY name')).rows as { name: string; checksum: string }[];
    return new Map(rows.map((r) => [r.name, r.checksum]));
  }
}
