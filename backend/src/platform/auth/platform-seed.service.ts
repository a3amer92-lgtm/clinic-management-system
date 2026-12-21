import { Injectable } from '@nestjs/common';
import { PlatformPrismaService } from '../prisma/platform-prisma.service.js';
import { PasswordService } from './password.service.js';
import { PLATFORM_PERMISSIONS, SUPER_ADMIN_ROLE } from './platform-access.js';

@Injectable()
export class PlatformSeedService {
  constructor(private readonly prisma: PlatformPrismaService, private readonly passwords: PasswordService) {}

  /** Idempotent: permission catalogue + super_admin role holding every permission. */
  async seedAccessModel(): Promise<void> {
    const db = this.prisma.client;
    for (const key of PLATFORM_PERMISSIONS) await db.platformPermission.upsert({ where: { key }, update: {}, create: { key } });
    const role = await db.platformRole.upsert({ where: { name: SUPER_ADMIN_ROLE }, update: {}, create: { name: SUPER_ADMIN_ROLE, description: 'Full platform access' } });
    const perms = await db.platformPermission.findMany();
    await db.platformRolePermission.createMany({ data: perms.map((p) => ({ roleId: role.id, permissionId: p.id })), skipDuplicates: true });
  }

  /** Creates the platform admin if absent. Never overwrites an existing password. */
  async ensureSuperAdmin(email: string, name: string, password: string): Promise<'created' | 'exists'> {
    await this.seedAccessModel();
    const db = this.prisma.client;
    const existing = await db.platformUser.findUnique({ where: { email: email.toLowerCase() } });
    if (existing) return 'exists';
    const role = await db.platformRole.findUniqueOrThrow({ where: { name: SUPER_ADMIN_ROLE } });
    await db.platformUser.create({
      data: { email: email.toLowerCase(), name, passwordHash: await this.passwords.hash(password), roles: { create: { roleId: role.id } } },
    });
    return 'created';
  }
}
