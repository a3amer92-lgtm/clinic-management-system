import { Body, Controller, Get, Param, ParseIntPipe, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards, DefaultValuePipe, ParseEnumPipe } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { PlatformAuthGuard, RequirePlatformPermission, type PlatformRequest } from '../auth/platform-auth.guard.js';
import { ChangeTenantStatusDto, CreateTenantDto, UpdateTenantDto } from './tenants.dto.js';
import { TenantsService } from './tenants.service.js';

enum TenantStatusParam { provisioning = 'provisioning', trial = 'trial', active = 'active', grace = 'grace', suspended = 'suspended', expired = 'expired', failed = 'failed' }

@ApiTags('platform-tenants')
@ApiCookieAuth('sid')
@UseGuards(PlatformAuthGuard)
@Controller('platform/tenants')
export class TenantsController {
  constructor(private readonly tenants: TenantsService) {}

  @Get() @RequirePlatformPermission('platform.tenants.read')
  list(
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('pageSize', new DefaultValuePipe(25), ParseIntPipe) pageSize: number,
    @Query('status', new ParseEnumPipe(TenantStatusParam, { optional: true })) status?: TenantStatusParam,
  ) { return this.tenants.list(page, pageSize, status); }

  @Get(':id') @RequirePlatformPermission('platform.tenants.read')
  get(@Param('id', ParseUUIDPipe) id: string) { return this.tenants.get(id); }

  @Post() @RequirePlatformPermission('platform.tenants.write')
  create(@Body() dto: CreateTenantDto, @Req() req: PlatformRequest) { return this.tenants.create(dto, req.platformUser!.userId); }

  @Patch(':id') @RequirePlatformPermission('platform.tenants.write')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTenantDto, @Req() req: PlatformRequest) { return this.tenants.update(id, dto, req.platformUser!.userId); }

  @Patch(':id/status') @RequirePlatformPermission('platform.tenants.write')
  changeStatus(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ChangeTenantStatusDto, @Req() req: PlatformRequest) { return this.tenants.changeStatus(id, dto, req.platformUser!.userId); }
}
