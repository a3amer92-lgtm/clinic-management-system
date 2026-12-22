import { ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvVars } from '../core/config/env.validation.js';
import type { Prisma } from '../generated/platform/client.js';
import type { ProvisioningState } from '../generated/platform/enums.js';
import { PasswordService } from '../platform/auth/password.service.js';
import { PlatformPrismaService } from '../platform/prisma/platform-prisma.service.js';
import { TenantDatabaseAdminService } from '../tenant-database/tenant-database-admin.service.js';
import { ProvisioningQueueService } from './provisioning-queue.service.js';
import type { ProvisioningPayload } from './provisioning-states.js';
import type { RegistrationDto } from './registration.dto.js';

/** Fields safe to return: never the payload (password hash) and never credentials or connection strings. */
const jobSelect = {
  id: true, tenantId: true, state: true, completedStep: true, failedStep: true, attempt: true, maxAttempts: true,
  lastError: true, nextAttemptAt: true, startedAt: true, finishedAt: true, createdAt: true, updatedAt: true,
} satisfies Prisma.TenantProvisioningJobSelect;

@Injectable()
export class ProvisioningService {
  constructor(
    private readonly prisma: PlatformPrismaService,
    private readonly config: ConfigService<EnvVars, true>,
    private readonly passwords: PasswordService,
    private readonly admin: TenantDatabaseAdminService,
    private readonly queue: ProvisioningQueueService,
  ) {}

  /** Refuses before anything is written when the server could never complete a provisioning. */
  assertAvailable(): void {
    if (!this.admin.configured || !this.config.get('TENANT_DB_ENCRYPTION_KEY', { infer: true }) || !this.queue.configured) {
      throw new ServiceUnavailableException('Tenant provisioning is not configured');
    }
  }

  /** Builds the stored payload; the administrator password is hashed here and never persisted in clear. */
  async buildPayload(dto: RegistrationDto): Promise<ProvisioningPayload> {
    return {
      branch: { code: dto.branch.code, name: dto.branch.name },
      admin: { username: dto.admin.username, displayName: dto.admin.displayName, passwordHash: await this.passwords.hash(dto.admin.password) },
    };
  }

  /** Creates the job and its first history entry inside the caller's transaction. */
  async createJob(tx: Prisma.TransactionClient, tenantId: string, payload: ProvisioningPayload, actorId: string) {
    const job = await tx.tenantProvisioningJob.create({
      data: { tenantId, payload: payload as unknown as Prisma.InputJsonValue, maxAttempts: this.config.get('PROVISIONING_MAX_ATTEMPTS', { infer: true }) },
      select: jobSelect,
    });
    await tx.tenantProvisioningEvent.create({ data: { jobId: job.id, type: 'created', toState: 'pending', attempt: 0 } });
    await tx.platformAuditLog.create({ data: { actorId, tenantId, action: 'platform.provisioning.request', detail: { jobId: job.id } } });
    return job;
  }

  schedule(jobId: string): Promise<boolean> {
    return this.queue.enqueue(jobId);
  }

  /** Starts provisioning for a tenant that so far only has its central record. */
  async startForExisting(tenantId: string, dto: RegistrationDto, actorId: string) {
    this.assertAvailable();
    const payload = await this.buildPayload(dto);
    const job = await this.prisma.client.$transaction(async (tx) => {
      // Row lock: concurrent requests for the same tenant queue here.
      await tx.$queryRaw`SELECT id FROM tenants WHERE id = ${tenantId}::uuid FOR UPDATE`;
      const tenant = await tx.tenant.findUnique({ where: { id: tenantId }, include: { _count: { select: { provisioningJobs: true } } } });
      if (!tenant) throw new NotFoundException('Tenant not found');
      if (tenant.status !== 'provisioning') throw new ConflictException('Tenant is not awaiting provisioning');
      if (tenant._count.provisioningJobs) throw new ConflictException('This tenant already has a provisioning job; use retry');
      return this.createJob(tx, tenantId, payload, actorId);
    });
    return { jobId: job.id, state: job.state, scheduled: await this.schedule(job.id) };
  }

  /** Manual retry of a failed job: resumes after the last committed step, reusing what already exists. */
  async retry(tenantId: string, actorId: string) {
    this.assertAvailable();
    const jobId = await this.prisma.client.$transaction(async (tx) => {
      const job = await tx.tenantProvisioningJob.findFirst({ where: { tenantId }, orderBy: { createdAt: 'desc' } });
      if (!job) throw new NotFoundException('No provisioning job for this tenant');
      const r = await tx.tenantProvisioningJob.updateMany({
        where: { id: job.id, state: 'failed', version: job.version },
        data: {
          state: job.completedStep, attempt: 0, failedStep: null, nextAttemptAt: null, finishedAt: null,
          maxAttempts: this.config.get('PROVISIONING_MAX_ATTEMPTS', { infer: true }), version: { increment: 1 },
        },
      });
      if (r.count !== 1) throw new ConflictException('Only a failed provisioning can be retried');
      await tx.tenantProvisioningEvent.create({ data: { jobId: job.id, type: 'manual_retry', fromState: 'failed', toState: job.completedStep, attempt: 0 } });
      await tx.platformAuditLog.create({ data: { actorId, tenantId, action: 'platform.provisioning.retry', detail: { jobId: job.id, resumeFrom: job.completedStep } } });
      return job.id;
    });
    return { jobId, scheduled: await this.schedule(jobId) };
  }

  async status(tenantId: string) {
    const jobs = await this.prisma.client.tenantProvisioningJob.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
      select: {
        ...jobSelect,
        events: {
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          select: { type: true, fromState: true, toState: true, step: true, attempt: true, errorCode: true, createdAt: true },
        },
      },
    });
    if (!jobs.length) throw new NotFoundException('No provisioning job for this tenant');
    return { jobs };
  }

  /**
   * `incomplete` = not activated. `databaseName` is set once resources were planned; comparing with
   * `completedStep` tells whether the database was actually confirmed (`pending`: it may or may not exist).
   */
  async list(page: number, pageSize: number, state?: ProvisioningState, incomplete = false) {
    const take = Math.min(Math.max(pageSize, 1), 100);
    const where: Prisma.TenantProvisioningJobWhereInput = { AND: [state ? { state } : {}, incomplete ? { state: { not: 'activated' } } : {}] };
    const [rows, total] = await Promise.all([
      this.prisma.client.tenantProvisioningJob.findMany({
        where, orderBy: { createdAt: 'desc' }, skip: (Math.max(page, 1) - 1) * take, take,
        select: { ...jobSelect, tenant: { select: { slug: true, name: true, status: true, connection: { select: { databaseName: true } } } } },
      }),
      this.prisma.client.tenantProvisioningJob.count({ where }),
    ]);
    const items = rows.map(({ tenant: { connection, ...tenant }, ...job }) => ({ ...job, tenant, databaseName: connection?.databaseName ?? null }));
    return { items, total, page: Math.max(page, 1), pageSize: take };
  }
}
