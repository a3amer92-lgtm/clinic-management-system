import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { scrubSecrets } from '../logging/sanitize.js';

/**
 * Uniform error envelope. Unknown errors are logged server-side and returned as a generic 500:
 * no stack trace, SQL, connection string or credential ever reaches the client.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request & { id?: string | number }>();
    const requestId = req.id !== undefined ? String(req.id) : undefined;

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] = 'Internal server error';
    let error = 'Internal Server Error';

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') message = body;
      else if (body && typeof body === 'object') {
        const b = body as { message?: string | string[]; error?: string };
        message = b.message ?? exception.message;
        error = b.error ?? exception.name;
      }
    } else {
      this.logger.error({ requestId, err: exception instanceof Error ? { name: exception.name, message: scrubSecrets(exception.message), stack: exception.stack ? scrubSecrets(exception.stack) : undefined } : scrubSecrets(String(exception)) }, 'Unhandled exception');
    }

    if (res.headersSent) return;
    res.status(status).json({ statusCode: status, error, message, requestId });
  }
}
