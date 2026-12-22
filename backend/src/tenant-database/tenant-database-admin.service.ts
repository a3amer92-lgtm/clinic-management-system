import { randomBytes } from 'node:crypto';
import { ServiceUnavailableException } from '@nestjs/common';
import pg from 'pg';
import { scrubSecrets } from '../core/logging/sanitize.js';
import { scramVerifier } from './scram.js';

export interface TenantDbNames { databaseName: string; ownerRole: string; appRole: string }
export interface TenantDbCredentials extends TenantDbNames { host: string; port: number; ownerPassword: string; appPassword: string }

const IDENT_RE = /^[a-z][a-z0-9_]{2,62}$/;

/**
 * Creates and drops the physical PostgreSQL objects of one tenant, using a server-level provisioning role
 * (CREATEDB + CREATEROLE, never superuser) given by TENANT_DB_ADMIN_URL.
 *
 * Per tenant:  database `clinic_t_<12 hex>`, an OWNER role (runs migrations, owns every object) and an APP role
 * (runtime: SELECT/INSERT/UPDATE/DELETE only; cannot alter schema, drop triggers or read migration bookkeeping).
 * PUBLIC's CONNECT right is revoked, so one tenant's roles cannot even connect to another tenant's database.
 * Returned credentials must be encrypted by the caller before storage and must never be logged.
 */
export class TenantDatabaseAdminService {
  constructor(private readonly adminUrl?: string, private readonly options: { statementTimeoutMs?: number } = {}) {}

  get configured(): boolean {
    return !!this.adminUrl;
  }

  private client(connectionString: string): pg.Client {
    const t = this.options.statementTimeoutMs;
    return new pg.Client({
      connectionString, application_name: 'tenant-db-admin',
      ...(t ? { statement_timeout: t, query_timeout: t + 1000, connectionTimeoutMillis: t } : {}),
    });
  }

  static generateNames(): TenantDbNames {
    const id = randomBytes(6).toString('hex');
    return { databaseName: `clinic_t_${id}`, ownerRole: `clinic_t_${id}_owner`, appRole: `clinic_t_${id}_app` };
  }

  private requireUrl(): URL {
    if (!this.adminUrl) throw new ServiceUnavailableException('Tenant database administration is not configured');
    return new URL(this.adminUrl);
  }

  connectionString(c: TenantDbCredentials, as: 'owner' | 'app'): string {
    const user = as === 'owner' ? c.ownerRole : c.appRole;
    const pw = as === 'owner' ? c.ownerPassword : c.appPassword;
    // TLS settings of the administrator connection apply to tenant connections too.
    const tls = new URLSearchParams();
    if (this.adminUrl) {
      for (const [k, v] of new URL(this.adminUrl).searchParams) if (['sslmode', 'sslrootcert', 'sslcert', 'sslkey'].includes(k)) tls.set(k, v);
    }
    const query = tls.size ? `?${tls.toString()}` : '';
    return `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(pw)}@${c.host}:${c.port}/${encodeURIComponent(c.databaseName)}${query}`;
  }

  private static validate(n: TenantDbNames): void {
    for (const v of [n.databaseName, n.ownerRole, n.appRole]) if (!IDENT_RE.test(v)) throw new Error('Invalid tenant database identifier');
    if (new Set([n.databaseName, n.ownerRole, n.appRole]).size !== 3) throw new Error('Tenant database identifiers must be distinct');
  }

  private async withAdmin<T>(fn: (c: pg.Client) => Promise<T>): Promise<T> {
    const client = this.client(this.requireUrl().toString());
    try {
      await client.connect();
    } catch (err) {
      throw new Error(`Cannot connect as tenant database administrator: ${scrubSecrets(err instanceof Error ? err.message : String(err))}`, { cause: err });
    }
    try { return await fn(client); } finally { await client.end(); }
  }

  async exists(databaseName: string): Promise<boolean> {
    return this.withAdmin(async (c) => (await c.query('SELECT 1 FROM pg_database WHERE datname = $1', [databaseName])).rowCount === 1);
  }

  /**
   * Chooses names and passwords WITHOUT creating anything, so a caller can persist them (encrypted) first.
   * A crash at any later point then leaves objects that {@link ensure} can finish, never ones with unknown passwords.
   */
  plan(names: TenantDbNames = TenantDatabaseAdminService.generateNames()): TenantDbCredentials {
    TenantDatabaseAdminService.validate(names);
    const url = this.requireUrl();
    return {
      ...names, host: url.hostname, port: Number(url.port || 5432),
      ownerPassword: randomBytes(24).toString('base64url'), appPassword: randomBytes(24).toString('base64url'),
    };
  }

  /** Creates roles + database + privileges. Fails if any object already exists. Cleans up what it created on failure. */
  async create(names: TenantDbNames = TenantDatabaseAdminService.generateNames()): Promise<TenantDbCredentials> {
    const creds = this.plan(names);
    const created = { owner: false, app: false, db: false };
    try {
      await this.withAdmin(async (c) => {
        const id = (s: string) => c.escapeIdentifier(s);
        await this.createRole(c, names.ownerRole, creds.ownerPassword, 5);
        created.owner = true;
        await this.grantOwnerToAdmin(c, names.ownerRole);
        await this.createRole(c, names.appRole, creds.appPassword, 20);
        created.app = true;
        // The owner inherits the app role so that, when dropping, the owner may terminate the app role's sessions (DROP DATABASE ... FORCE).
        await c.query(`GRANT ${id(names.appRole)} TO ${id(names.ownerRole)}`);
        await this.createDatabase(c, names);
        created.db = true;
      });
      await this.applyPrivileges(creds);
      return creds;
    } catch (err) {
      await this.dropObjects(names, created).catch(() => undefined);
      throw new Error(`Tenant database creation failed: ${scrubSecrets(err instanceof Error ? err.message : String(err))}`);
    }
  }

  /**
   * Idempotent form of {@link create} for resumable provisioning: creates only what is missing and re-applies
   * passwords and privileges. NEVER drops anything. Refuses to adopt a database owned by another role.
   */
  async ensure(creds: TenantDbCredentials): Promise<void> {
    TenantDatabaseAdminService.validate(creds);
    await this.withAdmin(async (c) => {
      // A superuser here could read every database on the server; refuse rather than provision with it.
      if ((await c.query('SELECT rolsuper FROM pg_roles WHERE rolname = current_user')).rows[0].rolsuper) {
        throw Object.assign(new Error('TENANT_DB_ADMIN_URL must not use a superuser'), { code: 'ADMIN_IS_SUPERUSER' });
      }
      const id = (s: string) => c.escapeIdentifier(s);
      const hasRole = async (r: string) => (await c.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [r])).rowCount === 1;
      const db = await c.query('SELECT pg_get_userbyid(datdba) AS owner FROM pg_database WHERE datname = $1', [creds.databaseName]);
      if (db.rowCount && db.rows[0].owner !== creds.ownerRole) {
        throw Object.assign(new Error('A database with this name belongs to another role'), { code: 'DATABASE_OWNER_MISMATCH' });
      }
      for (const [role, password, limit] of [[creds.ownerRole, creds.ownerPassword, 5], [creds.appRole, creds.appPassword, 20]] as const) {
        if (await hasRole(role)) await c.query(`ALTER ROLE ${id(role)} PASSWORD ${c.escapeLiteral(scramVerifier(password))}`);
        else await this.createRole(c, role, password, limit);
      }
      await this.grantOwnerToAdmin(c, creds.ownerRole);
      await c.query(`GRANT ${id(creds.appRole)} TO ${id(creds.ownerRole)}`);
      if (!db.rowCount) await this.createDatabase(c, creds);
    });
    await this.applyPrivileges(creds);
  }

  private async createRole(c: pg.Client, role: string, password: string, limit: number): Promise<void> {
    await c.query(`CREATE ROLE ${c.escapeIdentifier(role)} LOGIN PASSWORD ${c.escapeLiteral(scramVerifier(password))} NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION CONNECTION LIMIT ${limit}`);
  }

  /** PostgreSQL 16: a CREATEROLE (non-superuser) administrator must be allowed to SET ROLE to the owner to assign ownership. */
  private async grantOwnerToAdmin(c: pg.Client, ownerRole: string): Promise<void> {
    await c.query(`GRANT ${c.escapeIdentifier(ownerRole)} TO CURRENT_USER WITH INHERIT FALSE, SET TRUE`);
  }

  private async createDatabase(c: pg.Client, names: TenantDbNames): Promise<void> {
    await c.query(`CREATE DATABASE ${c.escapeIdentifier(names.databaseName)} OWNER ${c.escapeIdentifier(names.ownerRole)} TEMPLATE template0 ENCODING 'UTF8'`);
  }

  /**
   * Privileges are set AS THE OWNER. (Run by the administrator they would silently do nothing: only the owner can change them,
   * and an ineffective REVOKE would leave every tenant able to connect to every other tenant's database.)
   */
  private async applyPrivileges(creds: TenantDbCredentials): Promise<void> {
    const owner = this.client(this.connectionString(creds, 'owner'));
    await owner.connect();
    try {
      const id = (s: string) => owner.escapeIdentifier(s);
      await owner.query(`REVOKE ALL ON DATABASE ${id(creds.databaseName)} FROM PUBLIC`);
      await owner.query(`GRANT CONNECT ON DATABASE ${id(creds.databaseName)} TO ${id(creds.appRole)}`);
      await owner.query('REVOKE ALL ON SCHEMA public FROM PUBLIC');
      await owner.query(`GRANT USAGE ON SCHEMA public TO ${id(creds.appRole)}`);
      await owner.query(`ALTER DEFAULT PRIVILEGES FOR ROLE ${id(creds.ownerRole)} IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${id(creds.appRole)}`);
      const acl = (await owner.query('SELECT datacl::text AS acl FROM pg_database WHERE datname = current_database()')).rows[0].acl as string | null;
      if (acl === null || /(^\{|,)=/.test(acl)) throw new Error('PUBLIC still has privileges on the new database');
    } finally { await owner.end(); }
  }

  /** Drops database and roles (idempotent). Destructive: callers must be explicit platform-admin operations. */
  async drop(names: TenantDbNames): Promise<void> {
    TenantDatabaseAdminService.validate(names);
    await this.dropObjects(names, { owner: true, app: true, db: true });
  }

  private async dropObjects(names: TenantDbNames, what: { owner: boolean; app: boolean; db: boolean }): Promise<void> {
    await this.withAdmin(async (c) => {
      const id = (s: string) => c.escapeIdentifier(s);
      if (what.db) {
        const ownerExists = (await c.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [names.ownerRole])).rowCount === 1;
        // Only the owner (reachable via SET ROLE) may drop the database.
        if (ownerExists) {
          await this.grantOwnerToAdmin(c, names.ownerRole); // may be missing if creation was interrupted
          await c.query(`SET ROLE ${id(names.ownerRole)}`);
        }
        try { await c.query(`DROP DATABASE IF EXISTS ${id(names.databaseName)} WITH (FORCE)`); } finally { await c.query('RESET ROLE'); }
      }
      if (what.app) await c.query(`DROP ROLE IF EXISTS ${id(names.appRole)}`);
      if (what.owner) await c.query(`DROP ROLE IF EXISTS ${id(names.ownerRole)}`);
    });
  }
}
