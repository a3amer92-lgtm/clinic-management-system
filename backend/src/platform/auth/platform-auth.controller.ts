import { Body, Controller, Get, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';
import type { Response } from 'express';
import type { EnvVars } from '../../core/config/env.validation.js';
import { PLATFORM_COOKIE, PlatformAuthGuard, type PlatformRequest } from './platform-auth.guard.js';
import { PlatformAuthService } from './platform-auth.service.js';

export class PlatformLoginDto {
  @IsEmail() @MaxLength(254) email!: string;
  @IsString() @MinLength(1) @MaxLength(256) password!: string;
}

@ApiTags('platform-auth')
@Controller('platform/auth')
export class PlatformAuthController {
  constructor(private readonly auth: PlatformAuthService, private readonly config: ConfigService<EnvVars, true>) {}

  private cookieOptions(expires?: Date) {
    return {
      httpOnly: true,
      secure: this.config.get('NODE_ENV', { infer: true }) === 'production',
      sameSite: 'strict' as const,
      path: '/platform',
      ...(expires ? { expires } : {}),
    };
  }

  @Post('login')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async login(@Body() dto: PlatformLoginDto, @Req() req: PlatformRequest, @Res({ passthrough: true }) res: Response) {
    const { token, expiresAt } = await this.auth.login(dto.email, dto.password, { ip: req.ip, userAgent: req.headers['user-agent'] });
    res.cookie(PLATFORM_COOKIE, token, this.cookieOptions(expiresAt));
    return { expiresAt };
  }

  @Post('logout')
  @HttpCode(204)
  @ApiCookieAuth('sid')
  @UseGuards(PlatformAuthGuard)
  async logout(@Req() req: PlatformRequest, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout((req.cookies as Record<string, string>)[PLATFORM_COOKIE]!, req.platformUser!.userId);
    res.clearCookie(PLATFORM_COOKIE, this.cookieOptions());
  }

  @Get('me')
  @ApiCookieAuth('sid')
  @UseGuards(PlatformAuthGuard)
  me(@Req() req: PlatformRequest) {
    const u = req.platformUser!;
    return { id: u.userId, email: u.email, name: u.name, permissions: [...u.permissions].sort() };
  }
}
