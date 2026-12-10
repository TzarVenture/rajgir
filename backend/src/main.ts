import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Logger } from '@nestjs/common';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';
import { API_DOCS_PATH, setupApiDocs } from './common/http/api-docs';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    // The payment webhook signature is checked against the exact raw request body.
    rawBody: true,
  });

  configureApp(app);

  // CORS Configuration
  const allowedOrigins = process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(',').map((o) => o.trim())
    : ['http://localhost:3000', 'https://rajgirmarathon.com', 'https://www.rajgirmarathon.com'];

  app.enableCors({
    origin: (origin, callback) => {
      // Allow requests with no origin (e.g. mobile apps, curl, server-to-server)
      if (!origin || allowedOrigins.includes(origin) || process.env.NODE_ENV !== 'production') {
        callback(null, true);
      } else {
        // Refuse without an error: the browser blocks the response, the API does not log a 500.
        callback(null, false);
      }
    },
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    credentials: true,
  });

  // OpenAPI docs: never public (off in production; basic auth elsewhere). See common/http/api-docs.ts.
  const docsEnabled = setupApiDocs(app);

  const port = process.env.PORT || 4000;
  await app.listen(port, '0.0.0.0');

  logger.log(`Rajgir Marathon Backend API running on port ${port}`);
  logger.log(`API Base URL: http://localhost:${port}/api/v1`);
  if (docsEnabled) logger.log(`API docs: http://localhost:${port}/${API_DOCS_PATH}`);
}

bootstrap();

