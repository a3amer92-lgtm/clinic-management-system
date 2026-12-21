import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PlatformAuditService } from '../audit/platform-audit.service.js';
import { PlatformPrismaService } from '../prisma/platform-prisma.service.js';
import type { CreatePlanDto, PlanFeatureDto, UpdatePlanDto } from './plans.dto.js';

const include = { features: { orderBy: { featureKey: 'asc' as const } } };

function assertUniqueFeatures(features: PlanFeatureDto[] | undefined) {
  if (features && new Set(features.map((f) => f.featureKey)).size !== features.length) throw new BadRequestException('Duplicate featureKey');
}

@Injectable()
export class PlansService {
  constructor(private readonly prisma: PlatformPrismaService, private readonly audit: PlatformAuditService) {}

  list(activeOnly = false) {
    return this.prisma.client.subscriptionPlan.findMany({ where: activeOnly ? { isActive: true } : {}, include, orderBy: [{ interval: 'asc' }, { price: 'asc' }] });
  }

  async get(id: string) {
    const plan = await this.prisma.client.subscriptionPlan.findUnique({ where: { id }, include });
    if (!plan) throw new NotFoundException('Plan not found');
    return plan;
  }

  async create(dto: CreatePlanDto, actorId: string) {
    assertUniqueFeatures(dto.features);
    const { features, ...data } = dto;
    const plan = await this.prisma.client.subscriptionPlan.create({
      data: { ...data, features: features ? { create: features.map((f) => ({ featureKey: f.featureKey, limitValue: f.limitValue ?? null })) } : undefined },
      include,
    });
    await this.audit.record({ actorId, action: 'platform.plan.create', detail: { planId: plan.id, code: plan.code } });
    return plan;
  }

  async update(id: string, dto: UpdatePlanDto, actorId: string) {
    assertUniqueFeatures(dto.features);
    await this.get(id);
    const { features, ...data } = dto;
    const db = this.prisma.client;
    const plan = await db.$transaction(async (tx) => {
      if (features) {
        await tx.planFeature.deleteMany({ where: { planId: id } });
        await tx.planFeature.createMany({ data: features.map((f) => ({ planId: id, featureKey: f.featureKey, limitValue: f.limitValue ?? null })) });
      }
      return tx.subscriptionPlan.update({ where: { id }, data, include });
    });
    await this.audit.record({ actorId, action: 'platform.plan.update', detail: { planId: id, fields: Object.keys(dto) } });
    return plan;
  }
}
