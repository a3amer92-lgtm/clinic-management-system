import type { ProvisioningState } from '../generated/platform/enums.js';

export type ProvisioningStep = Exclude<ProvisioningState, 'pending' | 'failed'>;

/** The only legal forward transitions. */
export const NEXT_STEP: Partial<Record<ProvisioningState, ProvisioningStep>> = {
  pending: 'db_created',
  db_created: 'migrated',
  migrated: 'seeded',
  seeded: 'admin_created',
  admin_created: 'activated',
};

export interface ProvisioningPayload {
  branch: { code: string; name: string };
  admin: { username: string; displayName: string; passwordHash?: string };
}

export function retryDelayMs(baseMs: number, attempt: number): number {
  return Math.min(baseMs * 2 ** Math.max(attempt - 1, 0), 3_600_000);
}
