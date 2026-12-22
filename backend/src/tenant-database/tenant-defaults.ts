/**
 * Default content of a new tenant database.
 *
 * PROVISIONAL: the action-level permission matrix (open question Q1) is not decided yet. This catalogue only lists
 * resources named in DATABASE_SCHEMA.md plus organisation administration, and only ONE system role (the
 * administrator, holding every key) is seeded. Other default roles need Q1 and are added in Phase 8.
 */
export const TENANT_PERMISSIONS: readonly string[] = [
  'users.read', 'users.create', 'users.update', 'users.delete',
  'roles.read', 'roles.create', 'roles.update', 'roles.delete',
  'branches.read', 'branches.create', 'branches.update', 'branches.delete',
  'settings.read', 'settings.update',
  'audit.read',
  'patients.read', 'patients.create', 'patients.update', 'patients.delete',
  'appointments.read', 'appointments.create', 'appointments.update', 'appointments.delete',
  'payroll.read', 'payroll.create', 'payroll.approve',
  'advances.approve',
];

export const ADMIN_ROLE_NAME = 'مدير النظام';
export const ORGANIZATION_SETTING_KEY = 'organization.profile';
