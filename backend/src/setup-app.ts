import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { parseOrigins, type EnvVars } from './core/config/env.validation.js';
import { AllExceptionsFilter } from './core/http/all-exceptions.filter.js';

/** Shared by main.ts and the e2e tests so tests exercise the real pipeline. */
export function setupApp(app: INestApplication): void {
  const config = app.get<ConfigService<EnvVars, true>>(ConfigService);

  app.useLogger(app.get(Logger));
  app.use(helmet());
  app.use(cookieParser());
  app.enableCors({
    origin: parseOrigins(config.get('CORS_ORIGINS', { infer: true })),
    credentials: true,
  });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.useGlobalFilters(new AllExceptionsFilter());

  const isProd = config.get('NODE_ENV', { infer: true }) === 'production';
  if (!isProd || config.get('SWAGGER_ENABLED', { infer: true })) {
    const doc = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().setTitle('Clinic SaaS API').setVersion('0.1.0').addCookieAuth('sid').build(),
    );
    SwaggerModule.setup('docs', app, doc);
  }
}
