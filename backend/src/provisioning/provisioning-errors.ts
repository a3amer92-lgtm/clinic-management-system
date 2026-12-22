import { TenantMigrationError } from '../tenant-database/tenant-migrator.js';

export class ProvisioningError extends Error {
  constructor(readonly code: string, message: string = code) {
    super(message);
    this.name = 'ProvisioningError';
  }
}

/**
 * Reduces any failure to a short code that is safe to store and show: no message text, SQL, values or host names.
 * Sources: our own error codes, PostgreSQL SQLSTATE, Node errno, Prisma codes.
 */
export function safeErrorCode(err: unknown): string {
  for (let e: unknown = err, depth = 0; e && depth < 5; e = (e as { cause?: unknown }).cause, depth++) {
    const { code, message, name } = e as { code?: unknown; message?: unknown; name?: unknown };
    if (e instanceof TenantMigrationError && e.code !== 'MIGRATION_FAILED') return `MIGRATION_${e.code}`;
    if (typeof code === 'string') {
      if (name === 'ProvisioningError' || name === 'CredentialCipherError' || code === 'DATABASE_OWNER_MISMATCH' || code === 'ADMIN_IS_SUPERUSER') return code;
      if (/^P\d{4}$/.test(code)) return `PRISMA_${code}`;
      if (/^E[A-Z]+$/.test(code)) return code;
      if (/^[0-9A-Z]{5}$/.test(code)) return `PG_${code}`;
    }
    if (typeof message === 'string' && /timeout/i.test(message) && !(e instanceof TenantMigrationError)) return 'TIMEOUT';
  }
  return err instanceof TenantMigrationError ? 'MIGRATION_FAILED' : 'UNEXPECTED';
}
