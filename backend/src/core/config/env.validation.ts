import { plainToInstance, Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, Min, MinLength, validateSync, ValidateIf } from 'class-validator';

export const NODE_ENVS = ['development', 'test', 'production'] as const;
export const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

const ENCRYPTION_KEY_RE = /^[A-Za-z0-9+/]{43}=$/;
const int = (fallback: number) => ({ value }: { value: unknown }) => (value === undefined || value === '' ? fallback : Number(value));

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

  /** Server-level role with CREATEDB + CREATEROLE (not superuser) used to create tenant databases (Phase 5 provisioning). */
  @IsOptional() @IsString()
  TENANT_DB_ADMIN_URL?: string;

  @IsOptional() @IsString()
  REDIS_URL?: string;

  @ValidateIf((o: EnvVars) => o.NODE_ENV === 'production')
  @IsString() @MinLength(32)
  SESSION_SECRET?: string;

  /** Encrypts tenant database credentials at rest: base64 of exactly 32 bytes (`openssl rand -base64 32`). */
  @ValidateIf((o: EnvVars) => o.NODE_ENV === 'production' || !!o.TENANT_DB_ENCRYPTION_KEY)
  @Matches(ENCRYPTION_KEY_RE, { message: 'TENANT_DB_ENCRYPTION_KEY must be base64 of exactly 32 bytes' })
  TENANT_DB_ENCRYPTION_KEY?: string;

  /** Comma-separated retired keys, used only to decrypt during rotation. */
  @ValidateIf((o: EnvVars) => !!o.TENANT_DB_ENCRYPTION_KEYS_PREVIOUS)
  @Matches(/^[A-Za-z0-9+/]{43}=(,[A-Za-z0-9+/]{43}=)*$/, { message: 'TENANT_DB_ENCRYPTION_KEYS_PREVIOUS must be comma-separated base64 32-byte keys' })
  TENANT_DB_ENCRYPTION_KEYS_PREVIOUS?: string;

  /** Run the provisioning worker and reconciler inside this API process. */
  @IsIn(['true', 'false'])
  PROVISIONING_WORKER_ENABLED: 'true' | 'false' = 'true';

  @IsString() @Matches(/^[a-z0-9_-]{1,32}$/)
  PROVISIONING_QUEUE_PREFIX = 'clinic';

  @Transform(int(5)) @IsInt() @Min(1) @Max(20)
  PROVISIONING_MAX_ATTEMPTS = 5;

  @Transform(int(5000)) @IsInt() @Min(10) @Max(3_600_000)
  PROVISIONING_BACKOFF_MS = 5000;

  @Transform(int(300_000)) @IsInt() @Min(1000) @Max(3_600_000)
  PROVISIONING_JOB_TIMEOUT_MS = 300_000;

  @Transform(int(60_000)) @IsInt() @Min(100) @Max(600_000)
  PROVISIONING_STATEMENT_TIMEOUT_MS = 60_000;

  @Transform(int(30_000)) @IsInt() @Min(100) @Max(3_600_000)
  PROVISIONING_RECONCILE_MS = 30_000;

  @Transform(int(2)) @IsInt() @Min(1) @Max(20)
  PROVISIONING_CONCURRENCY = 2;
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
