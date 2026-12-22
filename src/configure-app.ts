import { RequestMethod, type INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { SESSION_COOKIE } from './modules/identity/presentation/session-cookie';
import { ENV } from './shared/infrastructure/config/config.module';
import type { Env } from './shared/infrastructure/config/env';
import { SESSION_SECURITY } from './shared/presentation/auth/auth.decorators';

export const API_PREFIX = 'v1';

/**
 * Setup shared by the real server and the end-to-end tests, so the tests
 * exercise exactly the same routes.
 */
export function configureApp(app: INestApplication): INestApplication {
  const env = app.get<Env>(ENV);
  const express = app as NestExpressApplication;
  // Behind the Cloud Run proxy, req.ip must be the client, not the proxy (rate limits).
  express.set('trust proxy', env.TRUST_PROXY_HOPS);
  express.disable('x-powered-by');
  useSecurityHeaders(app);
  app.enableCors({
    // Only the front end, on its own origin, with the session cookie.
    origin: [new URL(env.APP_URL).origin],
    credentials: true,
    exposedHeaders: ['Content-Disposition', 'Retry-After'],
  });
  app.setGlobalPrefix(API_PREFIX, {
    exclude: [
      { path: 'health', method: RequestMethod.GET },
      { path: 'health/db', method: RequestMethod.GET },
    ],
  });
  app.enableShutdownHooks();

  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('PSIEnquadre API')
      .setDescription('Pro-labore, Factor R and tax reminders for psychologists running a company')
      .setVersion('0.1.0')
      .addCookieAuth(SESSION_COOKIE, { type: 'apiKey', in: 'cookie' }, SESSION_SECURITY)
      .build(),
  );
  SwaggerModule.setup(`${API_PREFIX}/docs`, app, document, {
    jsonDocumentUrl: `${API_PREFIX}/openapi.json`,
  });
  return app;
}

/**
 * helmet everywhere. The API only returns JSON and files, so its content
 * security policy allows nothing; the Swagger UI pages need their own scripts.
 * `same-site` lets the front end (app.) read the API (api.) of the same domain.
 */
function useSecurityHeaders(app: INestApplication): void {
  const crossOriginResourcePolicy = { policy: 'same-site' as const };
  const api = helmet({
    contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    crossOriginResourcePolicy,
  });
  const docs = helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy });
  app.use((req: Request, res: Response, next: NextFunction) => {
    const isDocs = req.path.startsWith(`/${API_PREFIX}/docs`);
    // Responses carry patient and fiscal data: no browser or proxy may keep them.
    if (!isDocs) res.setHeader('Cache-Control', 'no-store');
    (isDocs ? docs : api)(req, res, next);
  });
}
