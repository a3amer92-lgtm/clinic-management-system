import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { cleanCode, cleanName, normalizeKey, normalizeUsername } from './normalize.js';

describe('normalizeKey (must match the frontend normKey)', () => {
  it('maps Arabic digits, strips diacritics and unifies letter forms', () => {
    assert.equal(normalizeKey('فرع ١٢'), 'فرع 12');
    assert.equal(normalizeKey('مَدينة'), 'مدينه');
    assert.equal(normalizeKey('أحمد'), normalizeKey('احمد'));
    assert.equal(normalizeKey('إبراهيم'), normalizeKey('ابراهيم'));
    assert.equal(normalizeKey('مستشفى'), normalizeKey('مستشفي'));
    assert.equal(normalizeKey('القاهرة'), normalizeKey('القاهره'));
  });
  it('collapses whitespace, lowercases and trims', () => {
    assert.equal(normalizeKey('  Main   Branch '), 'main branch');
    assert.equal(normalizeKey('كـــود'), 'كود');
  });
  it('helpers', () => {
    assert.equal(cleanCode(' A 1\t2 '), 'A12');
    assert.equal(cleanName('  a   b '), 'a b');
    assert.equal(normalizeUsername('  Dr.Ali '), 'dr.ali');
  });
});
