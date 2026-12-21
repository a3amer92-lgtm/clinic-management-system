import { plainToInstance, Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, Min, MinLength, validateSync, ValidateIf } from 'class-validator';

export const NODE_ENVS = ['development', 'test', 'production'] as const;
export const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

/**
 * Environment contract. Secrets are mandatory in production and optional elsewhere so that
 * local development and tests need no secret material. Values are never echoed in errors.
 */
export class EnvVars {
  @IsIn(NODE_ENVS)
  NODE_ENV: (typeof NODE_ENVS)[number] = 'development';

  @Transform(({ value }) => (value === undefined || value === '' ? 3000 : Number(value)))
  @IsInt() @Min(1) @Max(65535)
  PORT = 3000;

  @IsIn(LOG_LEVELS)
  LOG_LEVEL: (typeof LOG_LEVELS)[number] = 'info';

  /** Comma-separated list of allowed browser origins. Empty = no cross-origin access. */
  @IsString()
  CORS_ORIGINS = '';

  @Transform(({ value }) => value === 'true' || value === true)
  SWAGGER_ENABLED = false;

  /** Required in production; optional elsewhere so unit tests and tooling run without a database. */
  @ValidateIf((o: EnvVars) => o.NODE_ENV === 'production')
  @IsString() @MinLength(1)
  DATABASE_URL_PLATFORM?: string;

  @IsOptional() @IsString()
  REDIS_URL?: string;

  @ValidateIf((o: EnvVars) => o.NODE_ENV === 'production')
  @IsString() @MinLength(32)
  SESSION_SECRET?: string;

  /** Key used to encrypt tenant database credentials at rest (Phase 6). */
  @ValidateIf((o: EnvVars) => o.NODE_ENV === 'production')
  @IsString() @MinLength(32)
  TENANT_DB_ENCRYPTION_KEY?: string;
}

/** Validates raw environment values. Error text lists variable names and constraints only, never values. */
export function validateEnv(raw: Record<string, unknown>): EnvVars {
  const cleaned = Object.fromEntries(Object.entries(raw).filter(([, v]) => v !== undefined));
  const config = plainToInstance(EnvVars, cleaned, { enableImplicitConversion: false });
  const errors = validateSync(config, { skipMissingProperties: false, whitelist: false });
  if (errors.length) {
    const lines = errors.map((e) => `${e.property}: ${Object.values(e.constraints ?? {}).join('; ')}`);
    throw new Error(`Invalid environment configuration -> ${lines.join(' | ')}`);
  }
  return config;
}

export function parseOrigins(csv: string): string[] {
  return csv.split(',').map((s) => s.trim()).filter(Boolean);
}
