import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';

@ApiTags('health')
@Controller('health')
@SkipThrottle()
export class HealthController {
  @Get()
  @ApiOkResponse({ description: 'Liveness probe. Does not touch any database.' })
  check() {
    return { status: 'ok', uptimeSeconds: Math.round(process.uptime()) };
  }
}
