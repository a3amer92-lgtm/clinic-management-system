import { CanActivate, ExecutionContext, Injectable, SetMetadata, UnauthorizedException, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { createHash } from 'node:crypto';
import type { Request } from 'express';
import { PlatformPrismaService } from '../prisma/platform-prisma.service.js';
import type { PlatformPermissionKey, PlatformPrincipal } from './platform-access.js';

export const PLATFORM_COOKIE = 'psid';
export const REQUIRE_PLATFORM_PERMISSION = 'platform:permission';
export const sha256Hex = (v: string) => createHash('sha256').update(v).digest('hex');

/** Marks a handler/controller as requiring an authenticated platform user holding the permission. */
export const RequirePlatformPermission = (...keys: PlatformPermissionKey[]) => SetMetadata(REQUIRE_PLATFORM_PERMISSION, keys);

export type PlatformRequest = Request & { platformUser?: PlatformPrincipal };

@Injectable()
export class PlatformAuthGuard implements CanActivate {
  constructor(private readonly prisma: PlatformPrismaService, private readonly reflector: Reflector) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<PlatformRequest>();
    const token = (req.cookies as Record<string, unknown> | undefined)?.[PLATFORM_COOKIE];
    if (typeof token !== 'string' || token.length < 20) throw new UnauthorizedException();

    const session = await this.prisma.client.platformSession.findUnique({
      where: { tokenHash: sha256Hex(token) },
      include: { user: { include: { roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } } } },
    });
    if (!session || session.revokedAt || session.expiresAt <= new Date() || session.user.status !== 'active') throw new UnauthorizedException();

    const permissions = new Set(session.user.roles.flatMap((ur) => ur.role.permissions.map((rp) => rp.permission.key)));
    req.platformUser = { userId: session.user.id, email: session.user.email, name: session.user.name, permissions };

    const required = this.reflector.getAllAndOverride<string[] | undefined>(REQUIRE_PLATFORM_PERMISSION, [ctx.getHandler(), ctx.getClass()]) ?? [];
    if (!required.every((k) => permissions.has(k))) throw new ForbiddenException('Missing permission');
    return true;
  }
}
