import {
  applyRuleTemplateSchema,
  createRuleSchema,
  createRuleTemplateSchema,
  saveRuleSchema,
} from '@cadence/contracts';
import { Hono, type Context } from 'hono';
import type { Db } from '../../db/client.ts';
import { idFrom, projectIdFrom as projectId, readBody, type AppEnv } from '../../lib/http.ts';
import { createRule, deleteRule, getRule, listRules, saveRule } from './service.ts';
import { applyTemplate, createTemplate, deleteTemplate, listTemplates } from './templates.ts';

const ruleId = (c: Context) => idFrom(c.req.param('id') ?? '', 'Rule');

/** Mounted under /projects/:projectId. */
export function ruleRoutes(db: Db) {
  return new Hono<AppEnv>()
    .get('/rules', async (c) => c.json(await listRules(db, c.var.actor, projectId(c))))
    .post('/rules', async (c) =>
      c.json(await createRule(db, c.var.actor, projectId(c), await readBody(c, createRuleSchema)), 201),
    )
    .post('/rules/from-template', async (c) =>
      c.json(await applyTemplate(db, c.var.actor, projectId(c), await readBody(c, applyRuleTemplateSchema))),
    )
    .get('/rules/:id', async (c) => c.json(await getRule(db, c.var.actor, projectId(c), ruleId(c))))
    .put('/rules/:id/content', async (c) =>
      c.json(await saveRule(db, c.var.actor, projectId(c), ruleId(c), await readBody(c, saveRuleSchema))),
    )
    .delete('/rules/:id', async (c) => {
      await deleteRule(db, c.var.actor, projectId(c), ruleId(c));
      return c.body(null, 204);
    });
}

export function ruleTemplateRoutes(db: Db) {
  return new Hono<AppEnv>()
    .get('/', async (c) => c.json(await listTemplates(db, c.var.actor)))
    .post('/', async (c) => c.json(await createTemplate(db, c.var.actor, await readBody(c, createRuleTemplateSchema)), 201))
    .delete('/:id', async (c) => {
      await deleteTemplate(db, c.var.actor, idFrom(c.req.param('id'), 'Template'));
      return c.body(null, 204);
    });
}
