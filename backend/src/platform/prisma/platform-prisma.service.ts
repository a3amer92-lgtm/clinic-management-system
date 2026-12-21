import { Injectable, OnModuleDestroy, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../generated/platform/client.js';
import type { EnvVars } from '../../core/config/env.validation.js';

/**
 * Single, lazily created client for the central platform database.
 * Tenant databases are handled by a separate connection manager (Phase 6); this class must never be used for them.
 */
@Injectable()
export class PlatformPrismaService implements OnModuleDestroy {
  private instance?: PrismaClient;

  constructor(private readonly config: ConfigService<EnvVars, true>) {}

  get client(): PrismaClient {
    if (!this.instance) {
      const url = this.config.get('DATABASE_URL_PLATFORM', { infer: true });
      if (!url) throw new ServiceUnavailableException('Platform database is not configured');
      this.instance = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, max: 10 }) });
    }
    return this.instance;
  }

  /** True when a trivial query succeeds. Never throws and never exposes connection details. */
  async ping(): Promise<boolean> {
    try {
      await this.client.$queryRaw`SELECT 1`;
      return true;
    } catch {
      return false;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.instance?.$disconnect();
  }
}
