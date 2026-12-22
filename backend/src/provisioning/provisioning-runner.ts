import { Logger } from '@nestjs/common';
import pg from 'pg';
import { scrubSecrets } from '../core/logging/sanitize.js';
import type { Prisma } from '../generated/platform/client.js';
import type { ProvisioningState } from '../generated/platform/enums.js';
import type { PlatformPrismaService } from '../platform/prisma/platform-prisma.service.js';
import type { TenantDatabaseAdminService, TenantDbCredentials } from '../tenant-database/tenant-database-admin.service.js';
import type { TenantMigrator } from '../tenant-database/tenant-migrator.js';
import { missingSchemaObjects } from '../tenant-database/tenant-schema-verification.js';
import { createInitialAdmin, missingTenantData, seedTenantDefaults } from '../tenant-database/tenant-seed.js';
import type { CredentialCipher } from './credential-cipher.js';
import { ProvisioningError, safeErrorCode } from './provisioning-errors.js';
import { NEXT_STEP, retryDelayMs, type ProvisioningPayload, type ProvisioningStep } from './provisioning-states.js';

/** `retry`: this attempt failed, more are allowed. `failed`: terminal until a manual retry. */
export type RunOutcome = 'activated' | 'busy' | 'noop' | 'retry' | 'failed';

export interface RunnerSettings {
  platformUrl: string;
  backoffMs: number;
  jobTimeoutMs: number;
  statementTimeoutMs: number;
}

/**
 * Failure-injection points used by tests only (not reachable from configuration or HTTP).
 * `before`: nothing of the step has happened. `after`: side effects done, transition NOT yet recorded.
 */
export interface ProvisioningHooks {
  at?(point: 'before' | 'after' | 'credentials_stored', step: ProvisioningStep): Promise<void> | void;
}

const jobInclude = { tenant: true } satisfies Prisma.TenantProvisioningJobInclude;
type Job = Prisma.TenantProvisioningJobGetPayload<{ include: typeof jobInclude }>;

class StaleJobError extends Error {}

/**
 * The provisioning state machine. The central database is the only source of truth; every step is idempotent, so
 * a run can be repeated from the last committed step after any failure or crash.
 *
 * Exclusivity: a PostgreSQL session advisory lock per job (released automatically if the process dies), plus a
 * `version` check on every write in case the lock connection is lost while work continues.
 * (Session locks require a direct connection or session-mode pooling to the platform database.)
 */
export class ProvisioningRunner {
  private readonly logger = new Logger('Provisioning');

  constructor(
    private readonly prisma: PlatformPrismaService,
    private readonly admin: TenantDatabaseAdminService,
    private readonly migrator: TenantMigrator,
    private readonly cipher: () => CredentialCipher,
    private readonly settings: RunnerSettings,
    private readonly hooks: ProvisioningHooks = {},
  ) {}

  async run(jobId: string): Promise<RunOutcome> {
    const outcome = await this.locked(jobId, () => this.execute(jobId));
    return outcome ?? 'busy';
  }

  private async locked<T>(jobId: string, fn: () => Promise<T>): Promise<T | undefined> {
    const client = new pg.Client({ connectionString: this.settings.platformUrl, application_name: 'provisioning-lock' });
    client.on('error', () => this.logger.warn({ jobId }, 'Provisioning lock connection lost'));
    await client.connect();
    try {
      const r = await client.query('SELECT pg_try_advisory_lock(hashtextextended($1, 0)) AS ok', [`provisioning:${jobId}`]);
      return r.rows[0].ok ? await fn() : undefined;
    } finally {
      await client.end().catch(() => undefined); // closing the session releases the lock
    }
  }

  private async execute(jobId: string): Promise<RunOutcome> {
    let job = await this.prisma.client.tenantProvisioningJob.findUnique({ where: { id: jobId }, include: jobInclude });
    if (!job || job.state === 'activated' || job.state === 'failed') return 'noop';

    let step = NEXT_STEP[job.completedStep];
    try {
      if (job.attempt >= job.maxAttempts) {
        // Only reachable when earlier attempts died without recording a result (crash loop).
        await this.recordFailure(job, step!, 'ATTEMPTS_EXHAUSTED');
        return 'failed';
      }
      job = await this.write(job, { attempt: job.attempt + 1, startedAt: job.startedAt ?? new Date(), nextAttemptAt: null });
      const deadline = Date.now() + this.settings.jobTimeoutMs;

      while (step) {
        // Checked between steps; each statement inside a step is bounded by the statement timeout.
        if (Date.now() > deadline) throw new ProvisioningError('TIMEOUT');
        if (job.tenant.status !== 'provisioning') throw new ProvisioningError('TENANT_NOT_PROVISIONING');
        await this.hooks.at?.('before', step);
        job = await this.perform(step, job);
        step = NEXT_STEP[job.completedStep];
      }
      this.logger.log({ jobId, tenantId: job.tenantId }, 'Tenant provisioned and activated');
      return 'activated';
    } catch (err) {
      if (err instanceof StaleJobError) return 'busy';
      const code = safeErrorCode(err);
      // Prisma messages can echo query arguments, so only their code is logged.
      const name = err instanceof Error ? err.name : 'Error';
      const detail = name.startsWith('PrismaClient') ? name : scrubSecrets(err instanceof Error ? err.message : String(err));
      this.logger.warn({ jobId, tenantId: job.tenantId, step, attempt: job.attempt, code, detail }, 'Provisioning step failed');
      try {
        return await this.recordFailure(job, step!, code);
      } catch (recordError) {
        if (recordError instanceof StaleJobError) return 'busy';
        throw recordError;
      }
    }
  }

  private async perform(step: ProvisioningStep, job: Job): Promise<Job> {
    const payload = job.payload as unknown as ProvisioningPayload;
    const { statementTimeoutMs: timeout } = this.settings;
    const after = async () => { await this.hooks.at?.('after', step); };

    switch (step) {
      case 'db_created': {
        let creds = await this.storedCredentials(job.tenantId, true);
        // Not confirmed yet, so the location must follow the CURRENT server setting (an earlier attempt may have
        // recorded a wrong one). Names and passwords are kept.
        const { host, port } = this.admin.plan(creds);
        if (host !== creds.host || port !== creds.port) {
          await this.prisma.client.tenantDatabaseConnection.update({ where: { tenantId: job.tenantId }, data: { host, port } });
          creds = { ...creds, host, port };
        }
        await this.hooks.at?.('credentials_stored', step);
        await this.admin.ensure(creds);
        break;
      }
      case 'migrated': {
        const ownerUrl = this.admin.connectionString(await this.storedCredentials(job.tenantId), 'owner');
        await this.migrator.migrate(ownerUrl);
        if ((await this.migrator.status(ownerUrl)).pending.length) throw new ProvisioningError('MIGRATIONS_PENDING');
        const missing = await missingSchemaObjects(ownerUrl, timeout);
        if (missing.length) throw new ProvisioningError('SCHEMA_INCOMPLETE', `Missing: ${missing.join(', ')}`);
        break;
      }
      case 'seeded': {
        const { name, country, timezone, locale } = job.tenant;
        await seedTenantDefaults(await this.appUrl(job.tenantId), payload.branch, { name, country, timezone, locale }, timeout);
        break;
      }
      case 'admin_created': {
        const { passwordHash } = payload.admin;
        if (!passwordHash) throw new ProvisioningError('PAYLOAD_MISSING');
        await createInitialAdmin(await this.appUrl(job.tenantId), { ...payload.admin, passwordHash }, payload.branch.code, timeout);
        break;
      }
      case 'activated': {
        const missing = await missingTenantData(await this.appUrl(job.tenantId), payload.admin.username, payload.branch.code, timeout);
        if (missing.length) throw new ProvisioningError('DATA_INCOMPLETE', `Missing: ${missing.join(', ')}`);
        await after();
        return this.activate(job, payload);
      }
    }
    await after();
    return this.write(job, { state: step, completedStep: step, failedStep: null, lastError: null }, { type: 'transition', step });
  }

  private async appUrl(tenantId: string): Promise<string> {
    return this.admin.connectionString(await this.storedCredentials(tenantId), 'app');
  }

  /** Reads and decrypts the tenant's credentials; with `create`, first persists them BEFORE any object exists. */
  private async storedCredentials(tenantId: string, create = false): Promise<TenantDbCredentials> {
    const cipher = this.cipher();
    let row = await this.prisma.client.tenantDatabaseConnection.findUnique({ where: { tenantId } });
    if (!row) {
      if (!create) throw new ProvisioningError('CREDENTIALS_MISSING');
      const c = this.admin.plan();
      row = await this.prisma.client.tenantDatabaseConnection.create({
        data: {
          tenantId, host: c.host, port: c.port, databaseName: c.databaseName,
          dbUser: c.appRole, passwordEnc: cipher.encrypt(c.appPassword, { tenantId, purpose: 'app' }),
          ownerUser: c.ownerRole, ownerPasswordEnc: cipher.encrypt(c.ownerPassword, { tenantId, purpose: 'owner' }),
        },
      });
    }
    if (!row.ownerUser || !row.ownerPasswordEnc) throw new ProvisioningError('CREDENTIALS_MISSING');
    return {
      host: row.host, port: row.port, databaseName: row.databaseName,
      appRole: row.dbUser, appPassword: cipher.decrypt(row.passwordEnc, { tenantId, purpose: 'app' }),
      ownerRole: row.ownerUser, ownerPassword: cipher.decrypt(row.ownerPasswordEnc, { tenantId, purpose: 'owner' }),
    };
  }

  /** One transaction: the tenant becomes active if and only if the job becomes activated. */
  private async activate(job: Job, payload: ProvisioningPayload): Promise<Job> {
    const schemaVersion = this.migrator.listLocal().at(-1)!.name;
    const { username, displayName } = payload.admin;
    return this.prisma.client.$transaction(async (tx) => {
      const tenant = await tx.tenant.updateMany({
        where: { id: job.tenantId, status: 'provisioning' },
        data: { status: 'active', provisionedAt: new Date(), schemaVersion },
      });
      if (tenant.count !== 1) throw new ProvisioningError('TENANT_NOT_PROVISIONING');
      const updated = await this.writeIn(tx, job, {
        state: 'activated', completedStep: 'activated', failedStep: null, lastError: null, finishedAt: new Date(),
        payload: { branch: payload.branch, admin: { username, displayName } }, // drops the password hash
      }, { type: 'transition', step: 'activated' });
      await tx.platformAuditLog.create({ data: { action: 'platform.provisioning.activated', tenantId: job.tenantId, detail: { jobId: job.id } } });
      return updated;
    });
  }

  private async recordFailure(job: Job, step: ProvisioningStep, code: string): Promise<'retry' | 'failed'> {
    const terminal = job.attempt >= job.maxAttempts;
    const data: Prisma.TenantProvisioningJobUncheckedUpdateManyInput = {
      failedStep: step,
      lastError: `${step}: ${code}`,
      ...(terminal
        ? { state: 'failed' as ProvisioningState, finishedAt: new Date(), nextAttemptAt: null }
        : { nextAttemptAt: new Date(Date.now() + retryDelayMs(this.settings.backoffMs, job.attempt)) }),
    };
    await this.prisma.client.$transaction(async (tx) => {
      await this.writeIn(tx, job, data, { type: terminal ? 'failed' : 'attempt_failed', step, errorCode: code });
      if (terminal) {
        await tx.platformAuditLog.create({ data: { action: 'platform.provisioning.failed', tenantId: job.tenantId, detail: { jobId: job.id, step, code } } });
      }
    });
    return terminal ? 'failed' : 'retry';
  }

  private write(job: Job, data: Prisma.TenantProvisioningJobUncheckedUpdateManyInput, event?: EventInput): Promise<Job> {
    return this.prisma.client.$transaction((tx) => this.writeIn(tx, job, data, event));
  }

  private async writeIn(tx: Prisma.TransactionClient, job: Job, data: Prisma.TenantProvisioningJobUncheckedUpdateManyInput, event?: EventInput): Promise<Job> {
    const r = await tx.tenantProvisioningJob.updateMany({ where: { id: job.id, version: job.version }, data: { ...data, version: { increment: 1 } } });
    if (r.count !== 1) throw new StaleJobError();
    const updated = await tx.tenantProvisioningJob.findUniqueOrThrow({ where: { id: job.id }, include: jobInclude });
    if (event) {
      await tx.tenantProvisioningEvent.create({
        data: { jobId: job.id, type: event.type, step: event.step, errorCode: event.errorCode, fromState: job.state, toState: updated.state, attempt: updated.attempt },
      });
    }
    return updated;
  }

  /**
   * EXPLICIT, DESTRUCTIVE removal of the database and roles of a provisioning that failed. Never part of a retry
   * and not exposed over HTTP. Refused for any tenant that was ever activated or whose database holds users
   * beyond the initial administrator.
   */
  async cleanup(tenantId: string): Promise<void> {
    const found = await this.prisma.client.tenantProvisioningJob.findFirst({ where: { tenantId }, orderBy: { createdAt: 'desc' } });
    if (!found) throw new ProvisioningError('NO_JOB');
    const done = await this.locked(found.id, async () => {
      const job = await this.prisma.client.tenantProvisioningJob.findUniqueOrThrow({ where: { id: found.id }, include: jobInclude });
      if (job.state !== 'failed' || job.tenant.status !== 'provisioning' || job.tenant.provisionedAt) {
        throw new ProvisioningError('CLEANUP_REFUSED', 'Only a failed, never-activated provisioning can be cleaned up');
      }
      const row = await this.prisma.client.tenantDatabaseConnection.findUnique({ where: { tenantId } });
      let resumeFrom = job.completedStep;
      if (row) {
        const creds = await this.storedCredentials(tenantId);
        if (await this.admin.exists(creds.databaseName)) await this.assertNoUserData(this.admin.connectionString(creds, 'owner'), resumeFrom);
      }
      // Claim BEFORE destroying anything. A retry that got in first makes this version check fail (nothing is
      // dropped); a crash or a retry after it finds the resume point at the start, which `ensure()` handles.
      await this.write(job, { completedStep: 'pending' }, { type: 'cleanup' });
      resumeFrom = 'pending';
      if (row) await this.admin.drop(await this.storedCredentials(tenantId));
      await this.prisma.client.$transaction(async (tx) => {
        if (row) await tx.tenantDatabaseConnection.delete({ where: { tenantId } });
        await tx.platformAuditLog.create({ data: { action: 'platform.provisioning.cleanup', tenantId, detail: { jobId: job.id, databaseName: row?.databaseName ?? null } } });
      });
      return true;
    }).catch((err: unknown) => {
      if (err instanceof StaleJobError) throw new ProvisioningError('BUSY', 'The job changed while cleanup was starting; nothing was dropped');
      throw err;
    });
    if (!done) throw new ProvisioningError('BUSY', 'Provisioning is currently running for this tenant');
  }

  private async assertNoUserData(ownerUrl: string, completed: ProvisioningState): Promise<void> {
    const client = new pg.Client({ connectionString: ownerUrl, connectionTimeoutMillis: this.settings.statementTimeoutMs });
    try {
      await client.connect();
      const table = await client.query(`SELECT to_regclass('public.users') AS t`);
      if (table.rows[0].t === null) return;
      if (Number((await client.query('SELECT count(*) AS n FROM users')).rows[0].n) > 1) {
        throw new ProvisioningError('CLEANUP_REFUSED', 'The tenant database contains more than the initial administrator');
      }
    } catch (err) {
      // A database that never got past creation may be unreachable (privileges not applied yet) and holds no data.
      if (err instanceof ProvisioningError || completed !== 'pending') throw err;
    } finally {
      await client.end().catch(() => undefined);
    }
  }
}

interface EventInput { type: 'transition' | 'attempt_failed' | 'failed' | 'cleanup'; step?: ProvisioningStep; errorCode?: string }
