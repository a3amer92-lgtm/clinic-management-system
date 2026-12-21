import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/platform/client.js';
import { PlatformPrismaService } from '../prisma/platform-prisma.service.js';

@Injectable()
export class PlatformAuditService {
  constructor(private readonly prisma: PlatformPrismaService) {}

  /** Append-only. `detail` must never contain secrets or password material. */
  async record(entry: { actorId?: string | null; action: string; tenantId?: string | null; detail?: Prisma.InputJsonValue }): Promise<void> {
    await this.prisma.client.platformAuditLog.create({
      data: { actorId: entry.actorId ?? null, action: entry.action, tenantId: entry.tenantId ?? null, detail: entry.detail ?? {} },
    });
  }
}
