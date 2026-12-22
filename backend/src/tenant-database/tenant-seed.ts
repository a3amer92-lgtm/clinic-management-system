import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/tenant/client.js';
import { cleanCode, cleanName, normalizeKey, normalizeUsername } from '../core/text/normalize.js';
import { ADMIN_ROLE_NAME, ORGANIZATION_SETTING_KEY, TENANT_PERMISSIONS } from './tenant-defaults.js';

export interface FirstBranch { code: string; name: string }
export interface InitialAdmin { username: string; displayName: string; passwordHash: string }
export interface OrganizationProfile { name: string; country: string | null; timezone: string; locale: string }

/** Runs one unit of work on a short-lived tenant client, always as the runtime (app) role. */
async function withTenant<T>(appUrl: string, timeoutMs: number, fn: (db: PrismaClient) => Promise<T>): Promise<T> {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: appUrl, max: 1, statement_timeout: timeoutMs, connectionTimeoutMillis: timeoutMs }) });
  try { return await fn(db); } finally { await db.$disconnect(); }
}

/** Permission catalogue, administrator role, first branch and organisation profile. Re-runnable; never overwrites. */
export function seedTenantDefaults(appUrl: string, branch: FirstBranch, organization: OrganizationProfile, timeoutMs: number): Promise<void> {
  return withTenant(appUrl, timeoutMs, (db) => db.$transaction(async (tx) => {
    await tx.permission.createMany({ data: TENANT_PERMISSIONS.map((key) => ({ key })), skipDuplicates: true });
    const nameNorm = normalizeKey(ADMIN_ROLE_NAME);
    const role = (await tx.role.findUnique({ where: { nameNorm } }))
      ?? (await tx.role.create({ data: { name: ADMIN_ROLE_NAME, nameNorm, isSystem: true } }));
    const permissions = await tx.permission.findMany({ where: { key: { in: [...TENANT_PERMISSIONS] } } });
    await tx.rolePermission.createMany({ data: permissions.map((p) => ({ roleId: role.id, permissionId: p.id })), skipDuplicates: true });

    const code = cleanCode(branch.code);
    const name = cleanName(branch.name);
    if (!(await tx.branch.findUnique({ where: { codeNorm: normalizeKey(code) } }))) {
      await tx.branch.create({ data: { code, codeNorm: normalizeKey(code), name, nameNorm: normalizeKey(name) } });
    }
    await tx.setting.createMany({ data: [{ key: ORGANIZATION_SETTING_KEY, value: { ...organization } }], skipDuplicates: true });
  }));
}

/** The first administrator: all branches, system role, must change the operator-chosen password. Re-runnable. */
export function createInitialAdmin(appUrl: string, admin: InitialAdmin, branchCode: string, timeoutMs: number): Promise<void> {
  return withTenant(appUrl, timeoutMs, (db) => db.$transaction(async (tx) => {
    const usernameNorm = normalizeUsername(admin.username);
    if (await tx.user.findUnique({ where: { usernameNorm } })) return;
    const branch = await tx.branch.findUniqueOrThrow({ where: { codeNorm: normalizeKey(cleanCode(branchCode)) } });
    const role = await tx.role.findUniqueOrThrow({ where: { nameNorm: normalizeKey(ADMIN_ROLE_NAME) } });
    await tx.user.create({
      data: {
        username: admin.username.trim(), usernameNorm, displayName: cleanName(admin.displayName), passwordHash: admin.passwordHash,
        mainBranchId: branch.id, allBranches: true, mustChangePassword: true,
        branchAccess: { create: { branchId: branch.id } }, roles: { create: { roleId: role.id } },
      },
    });
  }));
}

/** Names of missing initial data (empty = complete). Checked immediately before activation. */
export function missingTenantData(appUrl: string, username: string, branchCode: string, timeoutMs: number): Promise<string[]> {
  return withTenant(appUrl, timeoutMs, async (db) => {
    const missing: string[] = [];
    if ((await db.permission.count({ where: { key: { in: [...TENANT_PERMISSIONS] } } })) !== TENANT_PERMISSIONS.length) missing.push('permissions');
    const role = await db.role.findUnique({ where: { nameNorm: normalizeKey(ADMIN_ROLE_NAME) }, include: { _count: { select: { permissions: true } } } });
    if (!role?.isSystem || role._count.permissions < TENANT_PERMISSIONS.length) missing.push('admin_role');
    if (!(await db.branch.findUnique({ where: { codeNorm: normalizeKey(cleanCode(branchCode)) } }))) missing.push('branch');
    const user = await db.user.findUnique({ where: { usernameNorm: normalizeUsername(username) }, include: { roles: true } });
    if (!user?.active || !user.loginAllowed || !user.roles.some((r) => r.roleId === role?.id)) missing.push('admin_user');
    return missing;
  });
}
