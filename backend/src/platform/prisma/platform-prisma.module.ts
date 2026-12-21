import { Global, Module } from '@nestjs/common';
import { PlatformPrismaService } from './platform-prisma.service.js';

@Global()
@Module({ providers: [PlatformPrismaService], exports: [PlatformPrismaService] })
export class PlatformPrismaModule {}
