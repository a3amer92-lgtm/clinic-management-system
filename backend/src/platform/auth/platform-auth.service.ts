import { HttpException, HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { PlatformPrismaService } from '../prisma/platform-prisma.service.js';
import { PlatformAuditService } from '../audit/platform-audit.service.js';
import { PasswordService } from './password.service.js';
import { sha256Hex } from './platform-auth.guard.js';

export const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
export const MAX_FAILED_ATTEMPTS = 5;
export const LOCK_MS = 15 * 60 * 1000;

@Injectable()
export class PlatformAuthService {
  constructor(
    private readonly prisma: PlatformPrismaService,
    private readonly passwords: PasswordService,
    private readonly audit: PlatformAuditService,
  ) {}

  async login(email: string, password: string, meta: { ip?: string; userAgent?: string }): Promise<{ token: string; expiresAt: Date }> {
    const db = this.prisma.client;
    const user = await db.platformUser.findUnique({ where: { email: email.trim().toLowerCase() } });

    if (!user || user.status !== 'active') {
      await this.passwords.verifyDummy(password);
      await this.audit.record({ action: 'platform.login.failed', detail: { reason: user ? 'disabled' : 'unknown' } });
      throw new UnauthorizedException('Invalid credentials');
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      await this.audit.record({ actorId: user.id, action: 'platform.login.locked' });
      throw new HttpException('Account temporarily locked', HttpStatus.TOO_MANY_REQUESTS);
    }

    if (!(await this.passwords.verify(user.passwordHash, password))) {
      const attempts = user.failedAttempts + 1;
      await db.platformUser.update({
        where: { id: user.id },
        data: { failedAttempts: attempts, lockedUntil: attempts >= MAX_FAILED_ATTEMPTS ? new Date(Date.now() + LOCK_MS) : null },
      });
      await this.audit.record({ actorId: user.id, action: 'platform.login.failed', detail: { reason: 'bad_password', attempts } });
      throw new UnauthorizedException('Invalid credentials');
    }

    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    await db.$transaction([
      db.platformUser.update({ where: { id: user.id }, data: { failedAttempts: 0, lockedUntil: null, lastLoginAt: new Date() } }),
      db.platformSession.create({ data: { userId: user.id, tokenHash: sha256Hex(token), expiresAt, ip: meta.ip?.slice(0, 64), userAgent: meta.userAgent?.slice(0, 255) } }),
    ]);
    await this.audit.record({ actorId: user.id, action: 'platform.login.ok' });
    return { token, expiresAt };
  }

  async logout(token: string, actorId: string): Promise<void> {
    await this.prisma.client.platformSession.updateMany({ where: { tokenHash: sha256Hex(token), revokedAt: null }, data: { revokedAt: new Date() } });
    await this.audit.record({ actorId, action: 'platform.logout' });
  }
}
