import { randomUUID } from 'node:crypto';
import type { Params } from 'nestjs-pino';

/** Paths that must never be written to logs, in any log line. */
export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-csrf-token"]',
  'res.headers["set-cookie"]',
  '*.password',
  '*.newPassword',
  '*.currentPassword',
  '*.token',
  '*.databaseUrl',
  '*.password_enc',
  '*.passwordEnc',
  '*.passwordHash',
  '*.ownerPassword',
  '*.appPassword',
  '*.ownerPasswordEnc',
  'req.body.registration.admin.password',
  'req.body.admin.password',
  'password',
  'databaseUrl',
];

export function buildLoggerParams(level: string): Params {
  return {
    pinoHttp: {
      level,
      autoLogging: { ignore: (req) => req.url === '/health' },
      redact: { paths: REDACT_PATHS, censor: '[REDACTED]' },
      genReqId: (req, res) => {
        const incoming = req.headers['x-request-id'];
        const id = typeof incoming === 'string' && /^[\w-]{8,64}$/.test(incoming) ? incoming : randomUUID();
        res.setHeader('x-request-id', id);
        return id;
      },
      serializers: {
        req: (req: { id: string; method: string; url: string }) => ({ id: req.id, method: req.method, url: req.url.split('?')[0] }),
      },
    },
  };
}
