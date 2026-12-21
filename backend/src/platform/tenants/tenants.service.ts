import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { TenantStatus } from '../../generated/platform/enums.js';
import { PlatformAuditService } from '../audit/platform-audit.service.js';
import { PlatformPrismaService } from '../prisma/platform-prisma.service.js';
import type { ChangeTenantStatusDto, CreateTenantDto, UpdateTenantDto } from './tenants.dto.js';

/** Fields safe to return. Database connection details are never selected. */
const publicSelect = {
  id: true, slug: true, name: true, status: true, country: true, timezone: true, locale: true,
  ownerEmail: true, schemaVersion: true, provisionedAt: true, createdAt: true, updatedAt: true,
} as const;

const SUSPENDABLE: TenantStatus[] = ['trial', 'active', 'grace'];

@Injectable()
export class TenantsService {
  constructor(private readonly prisma: PlatformPrismaService, private readonly audit: PlatformAuditService) {}

  async list(page = 1, pageSize = 25, status?: TenantStatus) {
    const take = Math.min(Math.max(pageSize, 1), 100);
    const skip = (Math.max(page, 1) - 1) * take;
    const where = status ? { status } : {};
    const [items, total] = await Promise.all([
      this.prisma.client.tenant.findMany({ where, select: publicSelect, orderBy: { createdAt: 'desc' }, skip, take }),
      this.prisma.client.tenant.count({ where }),
    ]);
    return { items, total, page: Math.max(page, 1), pageSize: take };
  }

  async get(id: string) {
    const tenant = await this.prisma.client.tenant.findUnique({ where: { id }, select: publicSelect });
    if (!tenant) throw new NotFoundException('Tenant not found');
    return tenant;
  }

  /** Creates the central record only. It stays `provisioning` (inactive) until the provisioning workflow (Phase 5) completes. */
  async create(dto: CreateTenantDto, actorId: string) {
    const tenant = await this.prisma.client.tenant.create({
      data: { slug: dto.slug, name: dto.name, ownerEmail: dto.ownerEmail.toLowerCase(), country: dto.country, timezone: dto.timezone, locale: dto.locale, status: 'provisioning' },
      select: publicSelect,
    });
    await this.audit.record({ actorId, tenantId: tenant.id, action: 'platform.tenant.create', detail: { slug: tenant.slug } });
    return tenant;
  }

  async update(id: string, dto: UpdateTenantDto, actorId: string) {
    await this.get(id);
    const tenant = await this.prisma.client.tenant.update({
      where: { id },
      data: { ...dto, ownerEmail: dto.ownerEmail?.toLowerCase() },
      select: publicSelect,
    });
    await this.audit.record({ actorId, tenantId: id, action: 'platform.tenant.update', detail: { fields: Object.keys(dto) } });
    return tenant;
  }

  async changeStatus(id: string, dto: ChangeTenantStatusDto, actorId: string) {
    const tenant = await this.get(id);
    if (dto.status === 'suspended') {
      if (!SUSPENDABLE.includes(tenant.status)) throw new ConflictException(`Cannot suspend a tenant in status "${tenant.status}"`);
    } else {
      // Reactivation never bypasses provisioning: only a fully provisioned, suspended tenant may return to active.
      if (tenant.status !== 'suspended' || !tenant.provisionedAt) throw new ConflictException('Only a fully provisioned, suspended tenant can be reactivated');
    }
    const updated = await this.prisma.client.tenant.update({ where: { id }, data: { status: dto.status }, select: publicSelect });
    await this.audit.record({ actorId, tenantId: id, action: `platform.tenant.${dto.status === 'suspended' ? 'suspend' : 'reactivate'}`, detail: { from: tenant.status, reason: dto.reason ?? null } });
    return updated;
  }
}
