import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { HTTPException } from 'hono/http-exception';
import { secureHeaders } from 'hono/secure-headers';
import { ZodError } from 'zod';
import type { Db } from './db/client.ts';
import { AppError, notFound } from './lib/errors.ts';
import type { AppEnv } from './lib/http.ts';
import { authRoutes, requireActor } from './modules/auth/routes.ts';
import { tokenRoutes } from './modules/auth/token-routes.ts';
import { checkRoutes } from './modules/checks/routes.ts';
import { dashboardRoutes } from './modules/dashboard/routes.ts';
import { documentRoutes } from './modules/documents/routes.ts';
import { googleRoutes, integrationRoutes, type IntegrationOptions } from './modules/integrations/routes.ts';
import { inviteRoutes, memberRoutes } from './modules/members/routes.ts';
import { projectRoutes } from './modules/projects/routes.ts';
import { noteRoutes, solutionRoutes } from './modules/solutions/routes.ts';
import { commentRoutes, taskRoutes } from './modules/tasks/routes.ts';

export interface AppOptions {
  db: Db;
  webOrigin: string;
  integrations: IntegrationOptions;
  logError?: (error: unknown) => void;
}

export function createApp({ db, webOrigin, integrations, logError = console.error }: AppOptions) {
  const app = new Hono<AppEnv>().basePath('/api');

  app.use(secureHeaders());
  // Browsers always name the site a write comes from. The CLI and bots send no origin, and no cookie either.
  app.use(async (c, next) => {
    const origin = c.req.header('origin');
    const isRead = c.req.method === 'GET' || c.req.method === 'HEAD';
    if (!isRead && origin !== undefined && origin !== webOrigin) {
      throw new AppError(403, 'wrong_origin', 'This request came from another site.');
    }
    await next();
  });
  app.use(bodyLimit({ maxSize: 2 * 1024 * 1024 }));

  app.get('/health', (c) => c.json({ ok: true }));
  app.route('/auth', authRoutes(db, { secureCookie: webOrigin.startsWith('https:') }));

  app.route('/checks', checkRoutes(db));
  app.route('/invites', inviteRoutes(db));

  // Everything below needs a signed-in user or a full token.
  app.use(requireActor(db));
  app.route('/tokens', tokenRoutes(db));
  app.route('/dashboard', dashboardRoutes(db));
  app.route('/projects', projectRoutes(db));
  app.route('/projects/:projectId', memberRoutes(db, { webOrigin }));
  app.route('/projects/:projectId', integrationRoutes(db, integrations));
  app.route('/projects/:projectId', documentRoutes(db));
  app.route('/google', googleRoutes(db, integrations, { webOrigin, logError }));
  app.route('/tasks', taskRoutes(db));
  app.route('/tasks', solutionRoutes(db));
  app.route('/comments', commentRoutes(db));
  app.route('/notes', noteRoutes(db));

  app.notFound(() => {
    throw notFound('Page');
  });

  app.onError((error, c) => {
    const reply = (status: AppError['status'] | 413 | 500, code: string, message: string) =>
      c.json({ error: { code, message } }, status);
    if (error instanceof AppError) return reply(error.status, error.code, error.message);
    if (error instanceof ZodError) {
      const issue = error.issues[0];
      const field = issue?.path.join('.');
      return reply(400, 'invalid', `${field ? `${field}: ` : ''}${issue?.message ?? 'Invalid request'}`);
    }
    if (error instanceof HTTPException) {
      if (error.status === 413) return reply(413, 'too_large', 'That is too large to save. The limit is 2 MB.');
      return reply(400, 'invalid', error.message || 'Invalid request');
    }
    logError(error);
    return reply(500, 'internal', 'Something went wrong on our side. Try again in a moment.');
  });

  return app;
}
