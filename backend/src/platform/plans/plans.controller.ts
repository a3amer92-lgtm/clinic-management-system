import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { PlatformAuthGuard, RequirePlatformPermission, type PlatformRequest } from '../auth/platform-auth.guard.js';
import { CreatePlanDto, UpdatePlanDto } from './plans.dto.js';
import { PlansService } from './plans.service.js';

@ApiTags('platform-plans')
@ApiCookieAuth('sid')
@UseGuards(PlatformAuthGuard)
@Controller('platform/plans')
export class PlansController {
  constructor(private readonly plans: PlansService) {}

  @Get() @RequirePlatformPermission('platform.plans.read')
  list(@Query('activeOnly') activeOnly?: string) { return this.plans.list(activeOnly === 'true'); }

  @Get(':id') @RequirePlatformPermission('platform.plans.read')
  get(@Param('id', ParseUUIDPipe) id: string) { return this.plans.get(id); }

  @Post() @RequirePlatformPermission('platform.plans.write')
  create(@Body() dto: CreatePlanDto, @Req() req: PlatformRequest) { return this.plans.create(dto, req.platformUser!.userId); }

  @Patch(':id') @RequirePlatformPermission('platform.plans.write')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePlanDto, @Req() req: PlatformRequest) { return this.plans.update(id, dto, req.platformUser!.userId); }
}
