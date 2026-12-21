import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseOrigins, validateEnv } from './env.validation.js';

describe('validateEnv', () => {
  it('applies defaults outside production without secrets', () => {
    const c = validateEnv({});
    assert.equal(c.NODE_ENV, 'development');
    assert.equal(c.PORT, 3000);
    assert.equal(c.SWAGGER_ENABLED, false);
  });

  it('requires strong secrets in production', () => {
    assert.throws(() => validateEnv({ NODE_ENV: 'production' }), /SESSION_SECRET/);
    assert.throws(() => validateEnv({ NODE_ENV: 'production', SESSION_SECRET: 'short', TENANT_DB_ENCRYPTION_KEY: 'x'.repeat(32) }), /SESSION_SECRET/);
    const secrets = { SESSION_SECRET: 's'.repeat(32), TENANT_DB_ENCRYPTION_KEY: 'k'.repeat(32) };
    assert.throws(() => validateEnv({ NODE_ENV: 'production', ...secrets }), /DATABASE_URL_PLATFORM/);
    const ok = validateEnv({ NODE_ENV: 'production', ...secrets, DATABASE_URL_PLATFORM: 'postgresql://u:p@h:5432/d' });
    assert.equal(ok.NODE_ENV, 'production');
  });

  it('rejects invalid values and never echoes secret values in the message', () => {
    const secret = 'super-secret-value-that-is-too-short';
    try {
      validateEnv({ NODE_ENV: 'production', SESSION_SECRET: secret.slice(0, 10), TENANT_DB_ENCRYPTION_KEY: 'k'.repeat(32), DATABASE_URL_PLATFORM: 'x', PORT: '99999' });
      assert.fail('should have thrown');
    } catch (e) {
      const msg = (e as Error).message;
      assert.match(msg, /PORT/);
      assert.ok(!msg.includes(secret.slice(0, 10)));
    }
  });

  it('parses the origin list', () => {
    assert.deepEqual(parseOrigins(' https://a.example , ,https://b.example'), ['https://a.example', 'https://b.example']);
    assert.deepEqual(parseOrigins(''), []);
  });
});
