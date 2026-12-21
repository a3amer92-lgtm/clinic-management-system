import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { scrubSecrets } from './sanitize.js';

describe('scrubSecrets', () => {
  it('removes URL credentials and key=value secrets', () => {
    const out = scrubSecrets('connect postgresql://admin:hunter2@db:5432/x?password=abc123&ssl=1 token=zzz');
    assert.ok(!out.includes('hunter2'));
    assert.ok(!out.includes('abc123'));
    assert.ok(!out.includes('zzz'));
    assert.ok(out.includes('postgresql://[REDACTED]@db:5432'));
  });
  it('leaves harmless text untouched', () => {
    assert.equal(scrubSecrets('Cannot read properties of undefined'), 'Cannot read properties of undefined');
  });
});
