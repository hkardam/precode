import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test';
import type { AddPersonResult, ProjectRole } from '@cadence/contracts';
import { eq, sql } from 'drizzle-orm';
import { invites } from '../src/db/schema.ts';
import { failure, startTestApp, webOrigin } from './harness.ts';

type App = Awaited<ReturnType<typeof startTestApp>>;
type Person = Awaited<ReturnType<App['addUser']>>;
let t: App;
let neha: Person;
let aarav: Person;
let sam: Person;
let outsider: Person;

beforeAll(async () => {
  t = await startTestApp('projects');
  [neha, aarav, sam, outsider] = [
    await t.addUser('Neha'),
    await t.addUser('Aarav'),
    await t.addUser('Sam'),
    await t.addUser('Olga'),
  ];
});
afterEach(async () => {
  expect(t.errors.splice(0)).toEqual([]);
  await t.db.execute(sql`truncate projects cascade`);
});
afterAll(() => t.stop());

const team = () => t.addProject({ maintainer: neha, developer: aarav, guest: sam });
const rolesIn = async (projectId: string) =>
  Object.fromEntries((await neha.api.members(projectId)).map((member) => [member.name, member.role]));
const secretOf = (result: AddPersonResult) => {
  if (result.outcome !== 'invited') throw new Error('Expected an invitation');
  return result.url.split('/join/')[1]!;
};

describe('projects', () => {
  test('anyone can create one, and becomes its maintainer', async () => {
    const created = await outsider.api.createProject({ name: 'Renewals', repos: ['a', 'a'] });
    expect(created).toMatchObject({
      name: 'Renewals',
      repos: ['a'],
      role: 'maintainer',
      can: { manage: true, createTasks: true },
    });
    expect(await outsider.api.projects()).toEqual([created]);
    expect(await outsider.api.members(created.id)).toMatchObject([{ name: 'Olga', role: 'maintainer' }]);
  });

  test('names are unique for each person, also when the button is pressed twice', async () => {
    const twice = await Promise.allSettled([1, 2, 3].map(() => neha.api.createProject({ name: 'Renewals' })));
    expect(twice.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect((await failure(neha.api.createProject({ name: 'renewals' }))).code).toBe('name_taken');
    expect((await outsider.api.createProject({ name: 'Renewals' })).name).toBe('Renewals');
  });

  test('are invisible to everyone outside them', async () => {
    const project = await team();
    const { key } = await neha.api.createTask({
      title: 'Live map',
      projectId: project.id,
      assigneeId: aarav.id,
      reviewerId: neha.id,
    });
    const saved = await aarav.api.saveSolution(key, { version: 0, sections: [{ id: 'a', type: 'text', title: 'A', body: 'x' }] });
    await aarav.api.submit(key, { version: saved.version });
    const { notes } = await neha.api.addNote(key, { sectionId: 'a', kind: 'question', text: 'Why?' });
    await neha.api.approve(key, { version: saved.version });
    expect((await neha.api.dashboard()).activity).not.toEqual([]);

    expect(await outsider.api.projects()).toEqual([]);
    expect(await outsider.api.tasks()).toEqual([]);
    expect(await outsider.api.tasks({ projectId: project.id, search: key })).toEqual([]);
    expect(await outsider.api.dashboard()).toEqual({ toWrite: [], toReview: [], mine: [], ready: [], activity: [] });
    const hidden = [
      () => outsider.api.task(key),
      () => outsider.api.addComment(key, { text: 'Hello' }),
      () => outsider.api.updateTask(key, { title: 'Mine' }),
      () => outsider.api.saveSolution(key, { version: 1, sections: [] }),
      () => outsider.api.approve(key, { version: 1 }),
      () => outsider.api.replyToNote(notes[0]!.id, { text: 'Hello' }),
      () => outsider.api.resolveNote(notes[0]!.id),
      () => outsider.api.members(project.id),
      () => outsider.api.invites(project.id),
      () => outsider.api.addPerson(project.id, { email: outsider.email, role: 'maintainer' }),
      () => outsider.api.updateMember(project.id, aarav.id, { role: 'guest' }),
      () => outsider.api.removeMember(project.id, aarav.id),
      () => outsider.api.removeMember(project.id, outsider.id),
    ];
    for (const call of hidden) expect((await failure(call())).status).toBe(404);
  });

  test('tasks can only involve people of the project', async () => {
    const project = await team();
    const create = (assigneeId: string, reviewerId: string) =>
      neha.api.createTask({ title: 'x', projectId: project.id, assigneeId, reviewerId });
    expect((await failure(create(outsider.id, neha.id))).status).toBe(400);
    expect((await failure(create(aarav.id, outsider.id))).status).toBe(400);
    const { key } = await create(aarav.id, neha.id);
    expect((await failure(neha.api.updateTask(key, { assigneeId: outsider.id }))).status).toBe(400);
  });
});

describe('people', () => {
  test('only maintainers manage people or see addresses', async () => {
    const project = await team();
    for (const person of [aarav, sam]) {
      const refused = [
        () => person.api.addPerson(project.id, { email: outsider.email, role: 'guest' }),
        () => person.api.updateMember(project.id, person.id, { role: 'maintainer' }),
        () => person.api.removeMember(project.id, neha.id),
        () => person.api.invites(project.id),
      ];
      for (const call of refused) expect((await failure(call())).status).toBe(403);
      expect((await person.api.members(project.id)).map((member) => member.email)).toEqual([null, null, null]);
    }
    expect((await neha.api.members(project.id)).map((member) => member.email)).toContain(aarav.email);
  });

  test('a new role counts from the next request', async () => {
    const project = await team();
    const create = () =>
      sam.api.createTask({ title: 'x', projectId: project.id, assigneeId: aarav.id, reviewerId: neha.id });
    expect((await failure(create())).status).toBe(403);
    await neha.api.updateMember(project.id, sam.id, { role: 'developer' });
    expect((await create()).creator.name).toBe('Sam');
  });

  test('a project always keeps a maintainer, even when two step down together', async () => {
    const project = await team();
    const stepDown = (person: Person) => person.api.updateMember(project.id, person.id, { role: 'developer' });
    expect((await failure(stepDown(neha))).code).toBe('last_maintainer');
    expect((await failure(neha.api.removeMember(project.id, neha.id))).code).toBe('last_maintainer');

    for (let round = 0; round < 5; round++) {
      const [current] = (await aarav.api.members(project.id)).filter((member) => member.role === 'maintainer');
      const [by, other] = current!.id === neha.id ? [neha, aarav] : [aarav, neha];
      await by.api.updateMember(project.id, other.id, { role: 'maintainer' });
      const results = await Promise.allSettled([stepDown(neha), stepDown(aarav)]);
      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
      expect(Object.values(await rolesIn(project.id)).filter((role) => role === 'maintainer')).toHaveLength(1);
    }
  });

  test('anyone can leave, and their open task can then be given to someone else', async () => {
    const project = await t.addProject({ maintainer: neha, developer: [aarav, sam] });
    const { key } = await neha.api.createTask({
      title: 'Live map',
      projectId: project.id,
      assigneeId: aarav.id,
      reviewerId: neha.id,
    });
    await aarav.api.removeMember(project.id, aarav.id);
    expect((await failure(aarav.api.task(key))).status).toBe(404);
    expect(await neha.api.task(key)).toMatchObject({ assignee: { name: 'Aarav' }, status: 'open' });
    expect((await neha.api.updateTask(key, { title: 'Courier map' })).title).toBe('Courier map');
    expect((await neha.api.updateTask(key, { assigneeId: sam.id })).assignee.name).toBe('Sam');
  });
});

describe('invitations', () => {
  const invite = async (email: string, role: ProjectRole = 'developer') => {
    const project = await team();
    const result = await neha.api.addPerson(project.id, { email, role });
    return { project, result, secret: secretOf(result) };
  };

  test('let someone new sign up and join with the chosen role, once', async () => {
    const { project, result, secret } = await invite('Priya@Cadence.test', 'reviewer');
    expect(result).toMatchObject({ url: `${webOrigin}/join/${secret}`, invite: { email: 'priya@cadence.test' } });
    const preview = await t.app.request(`${webOrigin}/api/invites/${secret}`);
    expect(await preview.json()).toEqual({
      email: 'priya@cadence.test',
      role: 'reviewer',
      invitedBy: { id: neha.id, name: 'Neha' },
      projectName: 'Delivery Tracker',
    });

    const priya = await t.addUser('Priya');
    expect(await priya.api.projects()).toEqual([]);
    expect(await priya.api.acceptInvite(secret)).toEqual({ projectId: project.id });
    expect((await priya.api.projects())[0]).toMatchObject({ role: 'reviewer', can: { manage: false } });
    expect(await neha.api.invites(project.id)).toEqual([]);
    expect((await failure(priya.api.acceptInvite(secret))).code).toBe('invite_gone');
  });

  test('only work for the address they were made for', async () => {
    const { project, secret } = await invite('someone@cadence.test');
    expect(await failure(outsider.api.acceptInvite(secret))).toMatchObject({ status: 403 });
    expect(await rolesIn(project.id)).not.toHaveProperty('Olga');
    expect(await neha.api.invites(project.id)).toHaveLength(1);
  });

  test('look the same whether or not the address has an account', async () => {
    const project = await team();
    const known = await neha.api.addPerson(project.id, { email: outsider.email, role: 'guest' });
    const unknown = await neha.api.addPerson(project.id, { email: 'nobody@cadence.test', role: 'guest' });
    expect([known.outcome, unknown.outcome]).toEqual(['invited', 'invited']);
    expect(JSON.stringify(known)).not.toContain('Olga');
  });

  test('stop working when replaced, cancelled or expired, and are stored only as a hash', async () => {
    const { project, secret: first } = await invite(outsider.email, 'guest');
    const second = secretOf(await neha.api.addPerson(project.id, { email: outsider.email, role: 'developer' }));
    const open = await neha.api.invites(project.id);
    expect(open).toMatchObject([{ role: 'developer' }]);
    expect(JSON.stringify([open, await t.db.select().from(invites)])).not.toContain(second);
    expect((await failure(outsider.api.acceptInvite(first))).status).toBe(404);

    await t.db.update(invites).set({ expiresAt: new Date(Date.now() - 1000) });
    expect((await failure(outsider.api.acceptInvite(second))).status).toBe(404);
    expect(await neha.api.invites(project.id)).toEqual([]);

    const third = secretOf(await neha.api.addPerson(project.id, { email: outsider.email, role: 'guest' }));
    await neha.api.revokeInvite(project.id, (await neha.api.invites(project.id))[0]!.id);
    expect((await failure(outsider.api.acceptInvite(third))).status).toBe(404);
  });

  test('go away with the maintainer who sent them, so they are no way back in', async () => {
    const project = await t.addProject({ maintainer: [neha, aarav] });
    const secret = secretOf(await aarav.api.addPerson(project.id, { email: outsider.email, role: 'maintainer' }));
    await neha.api.removeMember(project.id, aarav.id);
    expect((await failure(outsider.api.acceptInvite(secret))).status).toBe(404);
  });

  test('are not needed for people who already share a project', async () => {
    await team();
    const second = await neha.api.createProject({ name: 'Second' });
    const added = await neha.api.addPerson(second.id, { email: 'AARAV@cadence.test', role: 'reviewer' });
    expect(added).toEqual({ outcome: 'added', name: 'Aarav' });
    expect(await rolesIn(second.id)).toEqual({ Neha: 'maintainer', Aarav: 'reviewer' });
    const again = neha.api.addPerson(second.id, { email: aarav.email, role: 'guest' });
    expect((await failure(again)).code).toBe('already_member');
    // The role differs per project.
    expect((await aarav.api.projects()).map((project) => project.role)).toEqual(['developer', 'reviewer']);
    expect(await t.db.select().from(invites).where(eq(invites.projectId, second.id))).toEqual([]);
  });
});

test('maintainers change the Cadence switches, and everyone in the project sees them', async () => {
  const [mia, dan] = [await t.addUser('Mia'), await t.addUser('Dan')];
  const { id } = await t.addProject({ maintainer: mia, developer: dan });
  const seen = async () => (await dan.api.projects()).find((project) => project.id === id);
  expect(await seen()).toMatchObject({ isCadenceOn: true, checksPlanChanges: false });
  await mia.api.updateProject(id, { checksPlanChanges: true });
  await mia.api.updateProject(id, { isCadenceOn: false });
  expect(await seen()).toMatchObject({ isCadenceOn: false, checksPlanChanges: true });
  expect((await failure(dan.api.updateProject(id, { isCadenceOn: true }))).status).toBe(403);
});

describe('tags', () => {
  test('maintainers manage them, and changes reach the tasks that have them', async () => {
    const [ines, joao] = [await t.addUser('Ines'), await t.addUser('Joao')];
    const { id } = await t.addProject({ maintainer: ines, developer: joao }, { name: 'Tagged' });
    const tags = async () => (await joao.api.projects()).find((project) => project.id === id)?.tags.map(({ name }) => name);
    const tagsOf = async (key: string) => (await joao.api.task(key)).tags.map(({ name }) => name);
    await ines.api.addTag(id, { name: 'security' });
    await ines.api.addTag(id, { name: ' Bug ' });
    expect(await tags()).toEqual(['Bug', 'security']);
    expect((await failure(ines.api.addTag(id, { name: 'BUG' }))).code).toBe('name_taken');
    expect((await failure(joao.api.addTag(id, { name: 'mine' }))).status).toBe(403);

    const people = { assigneeId: joao.id, reviewerId: ines.id };
    const { key } = await joao.api.createTask({ title: 'Fix', projectId: id, ...people, tags: ['security', 'Bug'] });
    expect((await failure(ines.api.updateTag(id, { name: 'Bug', newName: 'Security' }))).code).toBe('name_taken');
    await ines.api.updateTag(id, { name: 'Bug', newName: 'bug' });
    expect(await tagsOf(key)).toEqual(['security', 'bug']);
    await ines.api.removeTag(id, { name: 'security' });
    expect(await tagsOf(key)).toEqual(['bug']);
    expect(await tags()).toEqual(['bug']);
    expect((await failure(joao.api.updateTask(key, { tags: ['security'] }))).status).toBe(400);
    expect((await failure(ines.api.removeTag(id, { name: 'security' }))).status).toBe(404);
  });
  test('have a colour, which can change on its own', async () => {
    const kai = await t.addUser('Kai');
    const { id } = await t.addProject({ maintainer: kai }, { name: 'Colourful' });
    await kai.api.addTag(id, { name: 'bug', color: '#E5484D' });
    await kai.api.addTag(id, { name: 'idea' });
    const tags = async () => (await kai.api.projects())[0]!.tags;
    expect(await tags()).toMatchObject([{ name: 'bug', color: '#e5484d' }, { name: 'idea' }]);
    await kai.api.updateTag(id, { name: 'bug', color: '#123456' });
    expect((await tags())[0]).toEqual({ name: 'bug', color: '#123456' });
    await kai.api.updateTag(id, { name: 'bug', newName: 'defect' });
    expect((await tags())[0]).toEqual({ name: 'defect', color: '#123456' });
    expect((await failure(kai.api.addTag(id, { name: 'x', color: 'red;' }))).status).toBe(400);
  });
});
