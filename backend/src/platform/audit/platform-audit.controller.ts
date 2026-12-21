import { Controller, DefaultValuePipe, Get, ParseIntPipe, Query, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { PlatformAuthGuard, RequirePlatformPermission } from '../auth/platform-auth.guard.js';
import { PlatformPrismaService } from '../prisma/platform-prisma.service.js';

@ApiTags('platform-audit')
@ApiCookieAuth('sid')
@UseGuards(PlatformAuthGuard)
@Controller('platform/audit-logs')
export class PlatformAuditController {
  constructor(private readonly prisma: PlatformPrismaService) {}

  @Get() @RequirePlatformPermission('platform.audit.read')
  list(@Query('limit', new DefaultValuePipe(50), ParseIntPipe) limit: number) {
    return this.prisma.client.platformAuditLog.findMany({ orderBy: { createdAt: 'desc' }, take: Math.min(Math.max(limit, 1), 200) });
  }
}
