import { Module } from '@nestjs/common';
import { PlatformAuditController } from './audit/platform-audit.controller.js';
import { PlatformAuditService } from './audit/platform-audit.service.js';
import { PasswordService } from './auth/password.service.js';
import { PlatformAuthController } from './auth/platform-auth.controller.js';
import { PlatformAuthGuard } from './auth/platform-auth.guard.js';
import { PlatformAuthService } from './auth/platform-auth.service.js';
import { PlatformSeedService } from './auth/platform-seed.service.js';
import { PlansController } from './plans/plans.controller.js';
import { PlansService } from './plans/plans.service.js';
import { PlatformPrismaModule } from './prisma/platform-prisma.module.js';
import { ProvisioningModule } from '../provisioning/provisioning.module.js';
import { ProvisioningController } from './tenants/provisioning.controller.js';
import { TenantsController } from './tenants/tenants.controller.js';
import { TenantsService } from './tenants/tenants.service.js';

@Module({
  imports: [PlatformPrismaModule, ProvisioningModule],
  controllers: [PlatformAuthController, PlansController, TenantsController, ProvisioningController, PlatformAuditController],
  providers: [PasswordService, PlatformAuditService, PlatformAuthService, PlatformAuthGuard, PlatformSeedService, PlansService, TenantsService],
  exports: [PlatformPrismaModule, PlatformSeedService, PasswordService],
})
export class PlatformModule {}
