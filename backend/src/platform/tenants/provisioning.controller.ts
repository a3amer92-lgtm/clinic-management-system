import { Body, Controller, DefaultValuePipe, Get, HttpCode, Param, ParseBoolPipe, ParseEnumPipe, ParseIntPipe, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { ProvisioningService } from '../../provisioning/provisioning.service.js';
import { RegistrationDto } from '../../provisioning/registration.dto.js';
import { PlatformAuthGuard, RequirePlatformPermission, type PlatformRequest } from '../auth/platform-auth.guard.js';

enum StateParam { pending = 'pending', db_created = 'db_created', migrated = 'migrated', seeded = 'seeded', admin_created = 'admin_created', activated = 'activated', failed = 'failed' }

@ApiTags('platform-provisioning')
@ApiCookieAuth('sid')
@UseGuards(PlatformAuthGuard)
@Controller('platform')
export class ProvisioningController {
  constructor(private readonly provisioning: ProvisioningService) {}

  @Get('provisioning-jobs') @RequirePlatformPermission('platform.tenants.read')
  list(
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('pageSize', new DefaultValuePipe(25), ParseIntPipe) pageSize: number,
    @Query('incomplete', new DefaultValuePipe(false), ParseBoolPipe) incomplete: boolean,
    @Query('state', new ParseEnumPipe(StateParam, { optional: true })) state?: StateParam,
  ) { return this.provisioning.list(page, pageSize, state, incomplete); }

  @Get('tenants/:id/provisioning') @RequirePlatformPermission('platform.tenants.read')
  status(@Param('id', ParseUUIDPipe) id: string) { return this.provisioning.status(id); }

  @Post('tenants/:id/provisioning') @HttpCode(202) @RequirePlatformPermission('platform.tenants.write')
  start(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RegistrationDto, @Req() req: PlatformRequest) {
    return this.provisioning.startForExisting(id, dto, req.platformUser!.userId);
  }

  @Post('tenants/:id/provisioning/retry') @HttpCode(202) @RequirePlatformPermission('platform.tenants.write')
  retry(@Param('id', ParseUUIDPipe) id: string, @Req() req: PlatformRequest) {
    return this.provisioning.retry(id, req.platformUser!.userId);
  }
}
