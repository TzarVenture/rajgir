import { Logger, ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { parseTrustProxy } from './common/http/client-ip';
import { API_DOCS_PATH } from './common/http/api-docs';
import { PrismaErrorFilter } from './common/http/prisma-error.filter';

/**
 * HTTP pipeline shared by main.ts and the integration tests, so tests exercise exactly what
 * production runs (prefix, validation, proxy trust).
 */
export function configureApp(app: NestExpressApplication): void {
  // How many reverse proxies sit in front of the API (default 1: Traefik/Dokploy). Express then
  // derives req.ip from the address that proxy saw, not from a client-supplied X-Forwarded-For.
  app.set('trust proxy', parseTrustProxy(process.env.TRUST_PROXY));

  // Security headers. The API only returns JSON, so its CSP forbids everything and it can never be
  // framed. The (non-production, password-protected) API docs page needs scripts and styles.
  const apiHeaders = helmet({
    contentSecurityPolicy: { useDefaults: false, directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    crossOriginResourcePolicy: { policy: 'same-site' },
  });
  const docsHeaders = helmet({ contentSecurityPolicy: false });
  app.use((req: Request, res: Response, next: NextFunction) =>
    (req.path.startsWith(`/${API_DOCS_PATH}`) ? docsHeaders : apiHeaders)(req, res, next),
  );
  app.disable('x-powered-by');

  app.setGlobalPrefix('api/v1');
  app.useGlobalFilters(new PrismaErrorFilter());

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  if (!process.env.INTERNAL_API_SECRET && process.env.NODE_ENV === 'production') {
    new Logger('Bootstrap').warn(
      'INTERNAL_API_SECRET is not set: rate limits fall back to the proxy-reported IP. ' +
        'Set the same secret on the frontend and backend so limits apply per visitor.',
    );
  }
}
