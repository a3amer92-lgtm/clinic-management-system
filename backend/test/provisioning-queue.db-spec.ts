import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { PROVISIONING_QUEUE, ProvisioningQueueService } from '../src/provisioning/provisioning-queue.service.js';
import type { ProvisioningRunner } from '../src/provisioning/provisioning-runner.js';
import type { ProvisioningStep } from '../src/provisioning/provisioning-states.js';
import { bootProvisioning, REDIS_URL, type ProvisioningEnv } from './helpers/provisioning-env.js';
import { ADMIN_DB_URL } from './helpers/test-db.js';

describe('provisioning queue (real Redis + PostgreSQL)', () => {
  let env: ProvisioningEnv;
  let redis: Redis;
  let queue: Queue;

  before(async () => {
    env = await bootProvisioning();
    redis = new Redis(REDIS_URL, { maxRetriesPerRequest: 1 });
    queue = new Queue(PROVISIONING_QUEUE, { connection: redis, prefix: env.prefix });
  });
  after(async () => { await queue.close(); redis.disconnect(); await env.close(); });

  const settings = (extra: Record<string, unknown> = {}) => ({
    REDIS_URL, PROVISIONING_QUEUE_PREFIX: env.prefix, PROVISIONING_MAX_ATTEMPTS: 3, PROVISIONING_BACKOFF_MS: 50,
    PROVISIONING_RECONCILE_MS: 500, PROVISIONING_CONCURRENCY: 2, PROVISIONING_WORKER_ENABLED: 'true', ...extra,
  });
  const service = (runner: ProvisioningRunner, extra: Record<string, unknown> = {}) =>
    new ProvisioningQueueService(new ConfigService(settings(extra)) as never, env.prisma, runner);
  const clear = async () => {
    await queue.obliterate({ force: true });
    await env.prisma.client.tenantProvisioningJob.updateMany({ where: { state: { notIn: ['activated', 'failed'] } }, data: { state: 'failed' } });
  };

  it('does not duplicate a queued job, and the reconciler rebuilds a lost queue', async () => {
    const q = service(env.runner());
    const { jobId, response } = await env.register();
    assert.equal(response.provisioning.scheduled, true);
    await q.enqueue(jobId);
    await q.enqueue(jobId);
    assert.equal((await queue.getJobCounts('waiting')).waiting, 1);
    await queue.obliterate({ force: true });
    assert.equal(await q.reconcile(), 1);
    assert.equal((await queue.getJobCounts('waiting')).waiting, 1);
    await q.stop();
    await clear();
  });

  it('the worker provisions a registered tenant in the background and leaves no job in Redis', async () => {
    const q = service(env.runner());
    assert.equal(await q.start(), true);
    const { jobId } = await env.register();
    await env.waitFor(jobId, 'activated');
    await q.stop();
    const counts = await queue.getJobCounts('waiting', 'active', 'delayed', 'completed', 'failed');
    assert.deepEqual(Object.values(counts).filter(Boolean), []);
  });

  it('retries with backoff until it succeeds, and stops after the attempt limit', async () => {
    let failures = 2;
    const flaky = service(env.runner({ hooks: { at: (p: string, s: ProvisioningStep) => { if (p === 'before' && s === 'migrated' && failures-- > 0) throw new Error('flaky'); } } }));
    await flaky.start();
    const a = await env.register();
    const done = await env.waitFor(a.jobId, 'activated');
    assert.equal(done.attempt, 3);
    await flaky.stop();

    const broken = service(env.runner({ hooks: { at: () => { throw new Error('always'); } } }));
    await broken.start();
    const b = await env.register();
    const failed = await env.waitFor(b.jobId, 'failed');
    assert.equal(failed.attempt, 3);
    assert.equal(failed.tenant.status, 'provisioning');
    await broken.stop();
  });

  it('PROVISIONING_WORKER_ENABLED=false starts nothing', async () => {
    assert.equal(await service(env.runner(), { PROVISIONING_WORKER_ENABLED: 'false' }).start(), false);
  });

  it('with Redis unreachable, enqueue returns false quickly and shutdown does not hang', async () => {
    const q = service(env.runner(), { REDIS_URL: 'redis://127.0.0.1:1' });
    const started = Date.now();
    assert.equal(await q.enqueue('00000000-0000-0000-0000-000000000000'), false);
    await q.stop();
    assert.ok(Date.now() - started < 8000);
  });

  it('a worker killed mid-job (SIGKILL) is recovered by a new worker without a duplicate database', { timeout: 150_000 }, async () => {
    await clear();
    const child = fork(join(process.cwd(), 'dist-test', 'test', 'helpers', 'crash-worker.js'), [], {
      env: { ...process.env, CRASH_CONFIG: JSON.stringify(settings({ DATABASE_URL_PLATFORM: env.db.url, TENANT_DB_ADMIN_URL: ADMIN_DB_URL, TENANT_DB_ENCRYPTION_KEY: env.key })) },
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    });
    const hung = once(child, 'message');
    const { tenantId, jobId } = await env.register();
    await hung;
    const before = await env.job(jobId);
    assert.deepEqual([before.state, before.attempt], ['pending', 1]);
    const databaseName = (await env.credentials(tenantId)).databaseName;
    child.kill('SIGKILL');
    await once(child, 'exit');

    const survivor = service(env.runner());
    await survivor.start();
    const done = await env.waitFor(jobId, 'activated', 120_000); // BullMQ frees the dead worker's job after its lock expires
    await survivor.stop();
    assert.equal(done.attempt, 2);
    assert.equal((await env.credentials(tenantId)).databaseName, databaseName);
  });
});
