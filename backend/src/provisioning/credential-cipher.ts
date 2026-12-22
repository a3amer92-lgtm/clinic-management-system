import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

const VERSION = 'v1';
const NONCE_BYTES = 12;
const TAG_BYTES = 16;

export class CredentialCipherError extends Error {
  constructor(readonly code: 'KEY_INVALID' | 'KEY_UNKNOWN' | 'ENVELOPE_INVALID' | 'AUTH_FAILED', message: string) {
    super(message);
    this.name = 'CredentialCipherError';
  }
}

/** A key is standard base64 of exactly 32 bytes (`openssl rand -base64 32`). The value is never echoed. */
export function parseEncryptionKey(value: string): Buffer {
  const key = Buffer.from(value, 'base64');
  if (!/^[A-Za-z0-9+/]{43}=$/.test(value) || key.length !== 32) {
    throw new CredentialCipherError('KEY_INVALID', 'Encryption key must be base64 of exactly 32 bytes');
  }
  return key;
}

const keyId = (key: Buffer) => createHash('sha256').update(key).digest('hex').slice(0, 8);

export interface CredentialContext { tenantId: string; purpose: 'owner' | 'app' }

/**
 * AES-256-GCM envelope `v1.<keyId>.<nonce>.<tag>.<ciphertext>` (base64url parts).
 * The tenant id and purpose are authenticated as additional data, so a ciphertext copied to another tenant's
 * row, or from the app column to the owner column, does not decrypt.
 * Rotation: encrypt with the current key; decrypt with the current or any previous key, chosen by key id.
 */
export class CredentialCipher {
  private readonly keys = new Map<string, Buffer>();
  private readonly currentId: string;

  constructor(currentKey: string, previousKeys: string[] = []) {
    const current = parseEncryptionKey(currentKey);
    this.currentId = keyId(current);
    for (const k of [current, ...previousKeys.map(parseEncryptionKey)]) this.keys.set(keyId(k), k);
  }

  private static aad(id: string, ctx: CredentialContext): Buffer {
    return Buffer.from(`${VERSION}|${id}|${ctx.tenantId}|${ctx.purpose}`, 'utf8');
  }

  encrypt(plaintext: string, ctx: CredentialContext): string {
    const nonce = randomBytes(NONCE_BYTES);
    const cipher = createCipheriv('aes-256-gcm', this.keys.get(this.currentId)!, nonce, { authTagLength: TAG_BYTES });
    cipher.setAAD(CredentialCipher.aad(this.currentId, ctx));
    const data = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    return [VERSION, this.currentId, nonce.toString('base64url'), cipher.getAuthTag().toString('base64url'), data.toString('base64url')].join('.');
  }

  decrypt(envelope: string, ctx: CredentialContext): string {
    const [version, id, nonce, tag, data, ...rest] = envelope.split('.');
    if (version !== VERSION || !id || !nonce || !tag || data === undefined || rest.length) {
      throw new CredentialCipherError('ENVELOPE_INVALID', 'Unrecognised credential envelope');
    }
    const key = this.keys.get(id);
    if (!key) throw new CredentialCipherError('KEY_UNKNOWN', 'No configured key matches this credential envelope');
    const n = Buffer.from(nonce, 'base64url');
    const t = Buffer.from(tag, 'base64url');
    if (n.length !== NONCE_BYTES || t.length !== TAG_BYTES) throw new CredentialCipherError('ENVELOPE_INVALID', 'Unrecognised credential envelope');
    try {
      const decipher = createDecipheriv('aes-256-gcm', key, n, { authTagLength: TAG_BYTES });
      decipher.setAAD(CredentialCipher.aad(id, ctx));
      decipher.setAuthTag(t);
      return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8');
    } catch {
      throw new CredentialCipherError('AUTH_FAILED', 'Credential envelope failed authentication');
    }
  }
}
