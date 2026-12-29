import { afterAll, beforeAll, expect, test } from 'bun:test';
import { viewConfigSchema } from '@cadence/contracts';
import { failure, startTestApp } from './harness.ts';

let t: Awaited<ReturnType<typeof startTestApp>>;
let mia: Awaited<ReturnType<typeof t.addUser>>;
let dan: typeof mia;
let guest: typeof mia;
let projectId: string;

beforeAll(async () => {
  t = await startTestApp('views');
  mia = await t.addUser('Mia');
  dan = await t.addUser('Dan');
  guest = await t.addUser('Gus');
  projectId = (await t.addProject({ maintainer: mia, developer: dan, guest }, { tags: ['bug', 'ui'] })).id;
});
afterAll(async () => {
  expect(t.errors).toEqual([]);
  await t.stop();
});

const config = viewConfigSchema.parse({ tags: ['bug'], due: ['overdue'], groupBy: 'assignee' });
const names = async (who: typeof mia) => (await who.api.views(projectId)).map(({ name }) => name);

test('private views stay with their owner, shared ones reach the project', async () => {
  const mine = await dan.api.createView(projectId, { name: 'Mine', config });
  const team = await dan.api.createView(projectId, { name: 'Team', isShared: true, config });
  expect(team).toMatchObject({ isShared: true, owner: { name: 'Dan' }, config, can: { edit: true } });
  expect(await names(dan)).toEqual(['Mine', 'Team']);
  expect(await names(mia)).toEqual(['Team']);
  expect((await failure(mia.api.updateView(projectId, mine.id, { name: 'x' }))).status).toBe(404);
  expect((await failure(mia.api.deleteView(projectId, mine.id))).status).toBe(404);

  expect((await guest.api.views(projectId))[0]?.can.edit).toBe(false);
  expect((await failure(guest.api.deleteView(projectId, team.id))).status).toBe(403);
  expect((await mia.api.updateView(projectId, team.id, { name: 'Bugs' })).name).toBe('Bugs');
  expect((await failure(mia.api.updateView(projectId, team.id, { isShared: false }))).status).toBe(403);
  await mia.api.deleteView(projectId, team.id);
  expect(await names(dan)).toEqual(['Mine']);
});

test('guests can save views, but not share them', async () => {
  const own = await guest.api.createView(projectId, { name: 'Own', config });
  expect((await failure(guest.api.createView(projectId, { name: 'x', isShared: true, config }))).status).toBe(403);
  expect((await failure(guest.api.updateView(projectId, own.id, { isShared: true }))).status).toBe(403);
});

test('follow a tag that is renamed, and let go of one that is removed', async () => {
  const { id } = await mia.api.createView(projectId, { name: 'Tags', config: { ...config, tags: ['ui', 'bug'] } });
  const tags = async () => (await mia.api.views(projectId)).find((view) => view.id === id)?.config.tags;
  await mia.api.updateTag(projectId, { name: 'bug', newName: 'defect' });
  expect(await tags()).toEqual(['ui', 'defect']);
  await mia.api.removeTag(projectId, { name: 'ui' });
  expect(await tags()).toEqual(['defect']);
});

test('need access to the project', async () => {
  const outsider = await t.addUser('Olga');
  expect((await failure(outsider.api.views(projectId))).status).toBe(404);
  expect((await failure(outsider.api.createView(projectId, { name: 'x', config }))).status).toBe(404);
});
