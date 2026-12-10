import { timingSafeEqual } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { NextFunction, Request, Response } from 'express';

export const API_DOCS_PATH = 'api/docs';

export interface ApiDocsConfig {
  enabled: boolean;
  user?: string;
  password?: string;
  /** Why the docs are off, for the startup log. */
  reason?: string;
}

/**
 * The OpenAPI docs describe every endpoint, so they are never public:
 * - never mounted in production;
 * - elsewhere only when SWAGGER_ENABLED=true, and only behind HTTP basic auth
 *   (SWAGGER_USER / SWAGGER_PASSWORD, password at least 12 characters).
 */
export function apiDocsConfig(env: NodeJS.ProcessEnv = process.env): ApiDocsConfig {
  if (env.NODE_ENV === 'production') return { enabled: false, reason: 'production' };
  if (env.SWAGGER_ENABLED !== 'true') return { enabled: false, reason: 'SWAGGER_ENABLED is not true' };
  const user = env.SWAGGER_USER?.trim();
  const password = env.SWAGGER_PASSWORD ?? '';
  if (!user || password.length < 12) {
    return { enabled: false, reason: 'SWAGGER_USER / SWAGGER_PASSWORD (12+ characters) are not set' };
  }
  return { enabled: true, user, password };
}

function sameSecret(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Express middleware: HTTP basic auth with constant-time comparison. */
export function basicAuth(user: string, password: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    const header = req.headers.authorization ?? '';
    if (header.startsWith('Basic ')) {
      const decoded = Buffer.from(header.slice(6), 'base64').toString('utf8');
      const split = decoded.indexOf(':');
      if (split > 0 && sameSecret(decoded.slice(0, split), user) && sameSecret(decoded.slice(split + 1), password)) {
        return next();
      }
    }
    res.setHeader('WWW-Authenticate', 'Basic realm="Rajgir Marathon API docs", charset="UTF-8"');
    res.status(401).send('Authentication required.');
  };
}

export function setupApiDocs(app: NestExpressApplication, config: ApiDocsConfig = apiDocsConfig()): boolean {
  const logger = new Logger('ApiDocs');
  if (!config.enabled || !config.user || !config.password) {
    logger.log(`API docs are off (${config.reason ?? 'disabled'}).`);
    return false;
  }

  // Protects the UI and the raw JSON/YAML documents.
  app.use(`/${API_DOCS_PATH}`, basicAuth(config.user, config.password));

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Rajgir Marathon API')
    .setDescription('Core Backend REST Services for Rajgir Marathon Platform')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup(API_DOCS_PATH, app, document, {
    jsonDocumentUrl: `${API_DOCS_PATH}/json`,
    yamlDocumentUrl: `${API_DOCS_PATH}/yaml`,
  });
  logger.log(`API docs at /${API_DOCS_PATH} (basic auth).`);
  return true;
}
