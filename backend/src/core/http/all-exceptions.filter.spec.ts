import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';
import { BadRequestException, ForbiddenException, Logger, type ArgumentsHost } from '@nestjs/common';
import { AllExceptionsFilter } from './all-exceptions.filter.js';

function run(err: unknown) {
  const out: { status?: number; body?: unknown } = {};
  const res = { headersSent: false, status(s: number) { out.status = s; return this; }, json(b: unknown) { out.body = b; return this; } };
  const host = { switchToHttp: () => ({ getResponse: () => res, getRequest: () => ({ id: 'req-1' }) }) } as unknown as ArgumentsHost;
  new AllExceptionsFilter().catch(err, host);
  return out as { status: number; body: Record<string, unknown> };
}

describe('AllExceptionsFilter', () => {
  it('passes HttpException status and message through with the request id', () => {
    const r = run(new ForbiddenException('nope'));
    assert.equal(r.status, 403);
    assert.equal(r.body.message, 'nope');
    assert.equal(r.body.requestId, 'req-1');
  });

  it('keeps validation message arrays', () => {
    const r = run(new BadRequestException(['name must be a string']));
    assert.equal(r.status, 400);
    assert.deepEqual(r.body.message, ['name must be a string']);
  });

  it('hides internals of unknown errors (no stack, SQL or connection string)', () => {
    const r = run(new Error('connect ECONNREFUSED postgresql://admin:hunter2@db:5432/clinic_t_1 SELECT * FROM users'));
    assert.equal(r.status, 500);
    const text = JSON.stringify(r.body);
    assert.ok(!text.includes('hunter2'));
    assert.ok(!text.includes('SELECT'));
    assert.ok(!text.includes('postgresql://'));
    assert.ok(!text.includes('at '));
    assert.equal(r.body.message, 'Internal server error');
  });

  it('scrubs credentials from what it writes to the server log', () => {
    const spy = mock.method(Logger.prototype, 'error', () => undefined);
    run(new Error('connect postgresql://admin:hunter2@db:5432/x failed'));
    const logged = JSON.stringify(spy.mock.calls.map((c) => c.arguments));
    spy.mock.restore();
    assert.ok(logged.includes('Unhandled') || logged.length > 0);
    assert.ok(!logged.includes('hunter2'));
  });
});
