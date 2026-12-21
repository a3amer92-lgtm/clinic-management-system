import { Controller, Get, HttpException, HttpStatus } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { PlatformPrismaService } from '../../platform/prisma/platform-prisma.service.js';

@ApiTags('health')
@Controller('health')
@SkipThrottle()
export class HealthController {
  constructor(private readonly platformDb: PlatformPrismaService) {}

  @Get()
  @ApiOkResponse({ description: 'Liveness probe. Does not touch any database.' })
  check() {
    return { status: 'ok', uptimeSeconds: Math.round(process.uptime()) };
  }

  @Get('ready')
  @ApiOkResponse({ description: 'Readiness: the central platform database answers a query.' })
  async ready() {
    if (!(await this.platformDb.ping())) {
      throw new HttpException({ status: 'unavailable', platformDb: 'down' }, HttpStatus.SERVICE_UNAVAILABLE);
    }
    return { status: 'ok', platformDb: 'up' };
  }
}
