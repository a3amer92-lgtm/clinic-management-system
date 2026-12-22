import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { describe, it } from 'node:test';
import { TenantMigrationError } from '../tenant-database/tenant-migrator.js';
import { CredentialCipher } from './credential-cipher.js';
import { safeErrorCode } from './provisioning-errors.js';

const key = () => randomBytes(32).toString('base64');
const ctx = { tenantId: '0198c0de-0000-7000-8000-000000000001', purpose: 'app' as const };

describe('CredentialCipher', () => {
  const k = key();
  const cipher = new CredentialCipher(k);

  it('round-trips with a fresh nonce each time and never contains the plaintext', () => {
    const a = cipher.encrypt('s3cret-value', ctx);
    const b = cipher.encrypt('s3cret-value', ctx);
    assert.notEqual(a, b);
    assert.match(a, /^v1\.[0-9a-f]{8}\./);
    assert.ok(!a.includes('s3cret') && !a.includes(Buffer.from('s3cret-value').toString('base64url')));
    assert.equal(cipher.decrypt(a, ctx), 's3cret-value');
  });

  it('rejects tampering, another tenant, another purpose and a wrong key', () => {
    const e = cipher.encrypt('value', ctx);
    const parts = e.split('.');
    parts[4] = Buffer.from('other').toString('base64url');
    assert.throws(() => cipher.decrypt(parts.join('.'), ctx), { code: 'AUTH_FAILED' });
    assert.throws(() => cipher.decrypt(e, { ...ctx, tenantId: '0198c0de-0000-7000-8000-000000000002' }), { code: 'AUTH_FAILED' });
    assert.throws(() => cipher.decrypt(e, { ...ctx, purpose: 'owner' }), { code: 'AUTH_FAILED' });
    assert.throws(() => new CredentialCipher(key()).decrypt(e, ctx), { code: 'KEY_UNKNOWN' });
    assert.throws(() => cipher.decrypt('v2.x.y.z.w', ctx), { code: 'ENVELOPE_INVALID' });
  });

  it('decrypts old envelopes after rotation and encrypts with the new key', () => {
    const old = cipher.encrypt('value', ctx);
    const rotated = new CredentialCipher(key(), [k]);
    assert.equal(rotated.decrypt(old, ctx), 'value');
    assert.notEqual(rotated.encrypt('value', ctx).split('.')[1], old.split('.')[1]);
  });

  it('rejects malformed keys without echoing them', () => {
    for (const bad of ['', 'short', 'k'.repeat(32), randomBytes(48).toString('base64')]) {
      assert.throws(() => new CredentialCipher(bad), (e: Error) => !bad || !e.message.includes(bad));
    }
  });
});

describe('safeErrorCode', () => {
  it('keeps only codes, never message text', () => {
    assert.equal(safeErrorCode(Object.assign(new Error('secret SQL'), { code: '42501' })), 'PG_42501');
    assert.equal(safeErrorCode(new Error('wrapper', { cause: Object.assign(new Error('x'), { code: 'ECONNREFUSED' }) })), 'ECONNREFUSED');
    assert.equal(safeErrorCode(new TenantMigrationError('CHECKSUM_MISMATCH', 'details')), 'MIGRATION_CHECKSUM_MISMATCH');
    assert.equal(safeErrorCode(new TenantMigrationError('MIGRATION_FAILED', 'details')), 'MIGRATION_FAILED');
    assert.equal(safeErrorCode(new Error('password=hunter2 rejected')), 'UNEXPECTED');
  });
});
