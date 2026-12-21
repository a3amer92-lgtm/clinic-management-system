export const PLATFORM_PERMISSIONS = [
  'platform.tenants.read',
  'platform.tenants.write',
  'platform.plans.read',
  'platform.plans.write',
  'platform.audit.read',
] as const;
export type PlatformPermissionKey = (typeof PLATFORM_PERMISSIONS)[number];

export const SUPER_ADMIN_ROLE = 'super_admin';

export interface PlatformPrincipal {
  userId: string;
  email: string;
  name: string;
  permissions: ReadonlySet<string>;
}
