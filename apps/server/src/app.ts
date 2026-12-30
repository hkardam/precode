import { maxDataUrlLength } from '@cadence/contracts';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { HTTPException } from 'hono/http-exception';
import { secureHeaders } from 'hono/secure-headers';
import { ZodError } from 'zod';
import type { Db } from './db/client.ts';
import { AppError, notFound } from './lib/errors.ts';
import type { AppEnv } from './lib/http.ts';
import { planEvalRoutes } from './modules/agents/plan-eval/routes.ts';
import type { AgentRunner } from './modules/agents/runner.ts';
import { authRoutes, requireActor } from './modules/auth/routes.ts';
import { tokenRoutes } from './modules/auth/token-routes.ts';
import type { Llm } from './modules/assistant/llm.ts';
import { assistantRoutes, promptRoutes } from './modules/assistant/routes.ts';
import type { LiveBoards } from './modules/boards/live.ts';
import { boardLinkRoutes, boardRoutes, projectBoardRoutes } from './modules/boards/routes.ts';
import { checkRoutes } from './modules/checks/routes.ts';
import { dashboardRoutes } from './modules/dashboard/routes.ts';
import { documentRoutes } from './modules/documents/routes.ts';
import { googleRoutes, integrationRoutes, type IntegrationOptions } from './modules/integrations/routes.ts';
import { inviteRoutes, memberRoutes } from './modules/members/routes.ts';
import { projectRoutes } from './modules/projects/routes.ts';
import { ruleRoutes, ruleTemplateRoutes } from './modules/rules/routes.ts';
import { noteRoutes, solutionRoutes } from './modules/solutions/routes.ts';
import { commentRoutes, taskRoutes } from './modules/tasks/routes.ts';
import { viewRoutes } from './modules/views/routes.ts';

export interface AppOptions {
  db: Db;
  webOrigin: string;
  live: LiveBoards;
  integrations: IntegrationOptions;
  /** Null when no model is set up. */
  llm: Llm | null;
  agents: AgentRunner;
  logError?: (error: unknown) => void;
}

const isPicturePath = (path: string) => /^\/api\/boards\/[^/]+\/files\//.test(path);

export function createApp({ db, webOrigin, live, integrations, llm, agents, logError = console.error }: AppOptions) {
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
  const pictureLimit = bodyLimit({ maxSize: maxDataUrlLength + 1000 });
  const usualLimit = bodyLimit({ maxSize: 2 * 1024 * 1024 });
  app.use((c, next) => (isPicturePath(c.req.path) ? pictureLimit(c, next) : usualLimit(c, next)));

  app.get('/health', (c) => c.json({ ok: true }));
  app.route('/auth', authRoutes(db, { secureCookie: webOrigin.startsWith('https:'), live }));

  app.route('/checks', checkRoutes(db));
  app.route('/invites', inviteRoutes(db));
  app.route('/board-links', boardLinkRoutes(db));

  // Everything below needs a signed-in user or a full token.
  app.use(requireActor(db));
  app.route('/tokens', tokenRoutes(db));
  app.route('/dashboard', dashboardRoutes(db));
  app.route('/projects', projectRoutes(db, { live }));
  app.route('/projects/:projectId', memberRoutes(db, { webOrigin, live }));
  app.route('/projects/:projectId', integrationRoutes(db, integrations));
  app.route('/projects/:projectId', documentRoutes(db));
  app.route('/projects/:projectId', projectBoardRoutes(db));
  app.route('/projects/:projectId', ruleRoutes(db));
  app.route('/projects/:projectId', promptRoutes(db));
  app.route('/projects/:projectId', viewRoutes(db));
  app.route('/rule-templates', ruleTemplateRoutes(db));
  app.route('/assistant', assistantRoutes(db, { llm, logError }));
  app.route('/boards', boardRoutes(db, { webOrigin, live, sealer: integrations.sealer, hasSlackApp: integrations.hasSlackApp }));
  app.route('/google', googleRoutes(db, integrations, { webOrigin, logError }));
  app.route('/tasks', taskRoutes(db));
  app.route('/tasks', solutionRoutes(db));
  app.route('/tasks', planEvalRoutes(db, agents));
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
      if (error.status === 413) return reply(413, 'too_large', `That is too large to save. The limit is ${isPicturePath(c.req.path) ? 4 : 2} MB.`);
      return reply(400, 'invalid', error.message || 'Invalid request');
    }
    logError(error);
    return reply(500, 'internal', 'Something went wrong on our side. Try again in a moment.');
  });

  return app;
}
