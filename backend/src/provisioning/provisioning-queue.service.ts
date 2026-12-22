import { Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import type { EnvVars } from '../core/config/env.validation.js';
import { PlatformPrismaService } from '../platform/prisma/platform-prisma.service.js';
import { ProvisioningRunner } from './provisioning-runner.js';

export const PROVISIONING_QUEUE = 'tenant-provisioning';
const ENQUEUE_TIMEOUT_MS = 2000;

/**
 * BullMQ is only the dispatcher. Jobs carry nothing but the provisioning job id and are removed when they finish;
 * state, attempts and history live in the central database. The reconciler re-enqueues every open job, which covers
 * Redis being down at registration, a flushed Redis and crashed workers. The BullMQ job id is the database job id,
 * so a job that is already waiting, delayed or active is never duplicated.
 */
@Injectable()
export class ProvisioningQueueService implements OnApplicationShutdown {
  private readonly logger = new Logger('ProvisioningQueue');
  private producer?: { redis: Redis; queue: Queue };
  private consumer?: { redis: Redis; worker: Worker };
  private timer?: NodeJS.Timeout;
  private reconciling?: Promise<number>;

  constructor(
    private readonly config: ConfigService<EnvVars, true>,
    private readonly prisma: PlatformPrismaService,
    private readonly runner: ProvisioningRunner,
  ) {}

  get configured(): boolean {
    return !!this.config.get('REDIS_URL', { infer: true });
  }

  private get prefix(): string {
    return this.config.get('PROVISIONING_QUEUE_PREFIX', { infer: true });
  }

  private connect(maxRetriesPerRequest: number | null): Redis {
    const redis = new Redis(this.config.get('REDIS_URL', { infer: true })!, { maxRetriesPerRequest });
    let lastLogged = 0;
    redis.on('error', (err: NodeJS.ErrnoException) => {
      if (Date.now() - lastLogged < 30_000) return;
      lastLogged = Date.now();
      this.logger.warn({ code: err.code ?? 'UNKNOWN' }, 'Redis connection error');
    });
    return redis;
  }

  private queue(): Queue {
    if (!this.producer) {
      const redis = this.connect(1);
      const queue = new Queue(PROVISIONING_QUEUE, { connection: redis, prefix: this.prefix });
      queue.on('error', () => undefined); // already reported by the connection listener
      this.producer = { redis, queue };
    }
    return this.producer.queue;
  }

  /** Never throws and never blocks a request for long: `false` means the reconciler will pick the job up later. */
  async enqueue(jobId: string): Promise<boolean> {
    if (!this.configured) return false;
    let timer: NodeJS.Timeout | undefined;
    try {
      const added = this.queue().add('provision', { jobId }, {
        jobId,
        attempts: this.config.get('PROVISIONING_MAX_ATTEMPTS', { infer: true }),
        backoff: { type: 'exponential', delay: this.config.get('PROVISIONING_BACKOFF_MS', { infer: true }) },
        removeOnComplete: true,
        removeOnFail: true,
      });
      await Promise.race([added, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('enqueue timeout')), ENQUEUE_TIMEOUT_MS); })]);
      return true;
    } catch {
      this.logger.warn({ jobId }, 'Could not enqueue provisioning job; the reconciler will retry');
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  /** Starts the worker and the reconciler. Called explicitly by the server entry point (never by CLI tools). */
  async start(): Promise<boolean> {
    if (this.config.get('PROVISIONING_WORKER_ENABLED', { infer: true }) === 'false' || !this.configured || this.consumer) return false;
    const redis = this.connect(null);
    const worker = new Worker(
      PROVISIONING_QUEUE,
      async (job) => {
        const outcome = await this.runner.run((job.data as { jobId: string }).jobId);
        if (outcome === 'retry') throw new Error('Provisioning attempt failed'); // triggers BullMQ exponential backoff
        return outcome;
      },
      { connection: redis, prefix: this.prefix, concurrency: this.config.get('PROVISIONING_CONCURRENCY', { infer: true }) },
    );
    worker.on('error', (err) => this.logger.warn({ name: err.name }, 'Provisioning worker error'));
    this.consumer = { redis, worker };
    this.timer = setInterval(() => void this.reconcile(), this.config.get('PROVISIONING_RECONCILE_MS', { infer: true }));
    this.timer.unref();
    void this.reconcile(); // recover whatever a previous process left unfinished
    return true;
  }

  /** Enqueues every open job whose retry time has come. Returns how many were submitted. */
  reconcile(): Promise<number> {
    this.reconciling ??= (async () => {
      try {
        const open = await this.prisma.client.tenantProvisioningJob.findMany({
          where: { state: { notIn: ['activated', 'failed'] }, OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: new Date() } }] },
          select: { id: true }, orderBy: { createdAt: 'asc' }, take: 200,
        });
        let count = 0;
        for (const j of open) if (await this.enqueue(j.id)) count++;
        return count;
      } catch {
        this.logger.warn('Provisioning reconciliation failed');
        return 0;
      } finally {
        this.reconciling = undefined;
      }
    })();
    return this.reconciling;
  }

  /** Waits for the active job to finish, then closes connections. */
  async stop(): Promise<void> {
    clearInterval(this.timer);
    await this.reconciling;
    if (this.consumer) {
      await this.consumer.worker.close();
      this.consumer.redis.disconnect();
      this.consumer = undefined;
    }
    if (this.producer) {
      const { queue, redis } = this.producer;
      this.producer = undefined;
      // close() can wait forever when Redis was never reachable.
      let timer: NodeJS.Timeout | undefined;
      await Promise.race([queue.close().catch(() => undefined), new Promise<void>((r) => { timer = setTimeout(r, 1000); })]);
      clearTimeout(timer);
      redis.disconnect();
    }
  }

  onApplicationShutdown(): Promise<void> {
    return this.stop();
  }
}
