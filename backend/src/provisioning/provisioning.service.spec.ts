import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ProvisioningService } from './provisioning.service.js';

describe('ProvisioningService availability', () => {
  const service = (admin: boolean, key: string | undefined, redis: boolean) =>
    new ProvisioningService({} as never, { get: () => key } as never, {} as never, { configured: admin } as never, { configured: redis } as never);

  it('refuses with 503 unless the admin URL, encryption key and Redis are all configured', () => {
    for (const s of [service(false, 'k', true), service(true, undefined, true), service(true, 'k', false)]) {
      assert.throws(() => s.assertAvailable(), { status: 503 });
    }
    assert.doesNotThrow(() => service(true, 'k', true).assertAvailable());
  });
});
