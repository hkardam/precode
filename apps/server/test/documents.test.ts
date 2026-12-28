import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test';
import { sql } from 'drizzle-orm';
import { documentVersions } from '../src/db/schema.ts';
import { failure, startTestApp } from './harness.ts';

type App = Awaited<ReturnType<typeof startTestApp>>;
type Person = Awaited<ReturnType<App['addUser']>>;
let t: App;
let neha: Person;
let aarav: Person;
let dev: Person;
let sam: Person;
let outsider: Person;

beforeAll(async () => {
  t = await startTestApp('documents');
  [neha, aarav, dev, sam, outsider] = [
    await t.addUser('Neha'),
    await t.addUser('Aarav'),
    await t.addUser('Dev'),
    await t.addUser('Sam'),
    await t.addUser('Olga'),
  ];
});
afterEach(async () => {
  expect(t.errors.splice(0)).toEqual([]);
  await t.db.execute(sql`truncate projects cascade`);
});
afterAll(() => t.stop());

const team = async () => (await t.addProject({ maintainer: neha, developer: [aarav, dev], guest: sam })).id;
const statusOf = async (call: Promise<unknown>) => (await failure(call)).status;
const codeOf = async (call: Promise<unknown>) => (await failure(call)).code;

describe('documents', () => {
  test('are created, saved and read back exactly', async () => {
    const id = await team();
    const text = '---\ntitle: Spec\n---\r\n\n<b>Hi</b> \t é 🎉\n';
    const created = await aarav.api.createDocument(id, { name: ' Spec.md ', content: text });
    expect(created).toMatchObject({ name: 'Spec.md', type: 'md', version: 1, content: text, folderId: null });

    const saved = await dev.api.saveDocument(id, created.id, { version: 1, content: 'Two' });
    expect(saved).toMatchObject({ version: 2, content: 'Two', updatedBy: { name: 'Dev' } });
    expect(await aarav.api.document(id, created.id)).toMatchObject({ version: 2, content: 'Two' });
    expect(await aarav.api.documentVersions(id, created.id)).toMatchObject([
      { version: 2, savedBy: { name: 'Dev' } },
      { version: 1, savedBy: { name: 'Aarav' } },
    ]);
    expect((await sam.api.documentVersion(id, created.id, 1)).content).toBe(text);
    expect(await statusOf(sam.api.documentVersion(id, created.id, 3))).toBe(404);
  });

  test('saving the same text makes no new version', async () => {
    const id = await team();
    const { id: doc } = await aarav.api.createDocument(id, { name: 'a.txt', content: 'One' });
    expect((await aarav.api.saveDocument(id, doc, { version: 1, content: 'One' })).version).toBe(1);
  });

  test('two people saving at once never overwrite each other', async () => {
    const id = await team();
    const { id: doc } = await aarav.api.createDocument(id, { name: 'a.txt' });
    const saves = await Promise.allSettled([
      aarav.api.saveDocument(id, doc, { version: 1, content: 'Aarav' }),
      dev.api.saveDocument(id, doc, { version: 1, content: 'Dev' }),
    ]);
    expect(saves.filter((save) => save.status === 'fulfilled')).toHaveLength(1);
    expect(saves.find((save) => save.status === 'rejected')?.reason).toMatchObject({ status: 409, code: 'stale_version' });
  });

  test('names are unique in a folder, also when two arrive together', async () => {
    const id = await team();
    const twice = await Promise.allSettled([1, 2, 3].map(() => aarav.api.createDocument(id, { name: 'a.txt' })));
    expect(twice.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(await codeOf(aarav.api.createDocument(id, { name: 'A.TXT' }))).toBe('name_taken');

    const folder = await aarav.api.createFolder(id, { name: 'Specs' });
    const inside = await aarav.api.createDocument(id, { name: 'a.txt', folderId: folder.id });
    expect(await codeOf(aarav.api.updateDocument(id, inside.id, { folderId: null }))).toBe('name_taken');
    expect(await aarav.api.updateDocument(id, inside.id, { name: 'b.md', folderId: null })).toMatchObject({
      name: 'b.md',
      type: 'md',
      folderId: null,
      version: 1,
    });
  });

  test('refuses other types, binary content and too much text', async () => {
    const id = await team();
    expect(await statusOf(aarav.api.createDocument(id, { name: 'a.exe' }))).toBe(400);
    expect(await statusOf(aarav.api.createDocument(id, { name: 'a.txt', content: 'a\0' }))).toBe(400);
    expect(await statusOf(aarav.api.createDocument(id, { name: 'a.txt', content: 'a'.repeat(1024 * 1024 + 1) }))).toBe(400);
    const { id: doc } = await aarav.api.createDocument(id, { name: 'a.txt' });
    expect(await statusOf(aarav.api.updateDocument(id, doc, { name: 'a.png' }))).toBe(400);
  });

  test('guests only read, and only the creator or a maintainer deletes', async () => {
    const id = await team();
    const doc = await aarav.api.createDocument(id, { name: 'a.txt', content: 'One' });
    const folder = await aarav.api.createFolder(id, { name: 'Specs' });
    expect((await sam.api.document(id, doc.id)).can).toEqual({ edit: false, delete: false });
    expect((await sam.api.documents(id)).can).toEqual({ edit: false });
    const refused = [
      () => sam.api.createDocument(id, { name: 'b.txt' }),
      () => sam.api.saveDocument(id, doc.id, { version: 1, content: 'Two' }),
      () => sam.api.updateDocument(id, doc.id, { name: 'b.txt' }),
      () => sam.api.deleteDocument(id, doc.id),
      () => sam.api.createFolder(id, { name: 'Mine' }),
      () => sam.api.renameFolder(id, folder.id, { name: 'Mine' }),
      () => sam.api.deleteFolder(id, folder.id),
      () => dev.api.deleteDocument(id, doc.id),
    ];
    for (const call of refused) expect(await statusOf(call())).toBe(403);

    await aarav.api.deleteDocument(id, doc.id);
    expect(await statusOf(aarav.api.document(id, doc.id))).toBe(404);
    const other = await aarav.api.createDocument(id, { name: 'a.txt' });
    await neha.api.deleteDocument(id, other.id);
    expect(await t.db.select().from(documentVersions)).toEqual([]);
  });

  test('are invisible outside their project', async () => {
    const id = await team();
    const doc = await aarav.api.createDocument(id, { name: 'a.txt' });
    const folder = await aarav.api.createFolder(id, { name: 'Specs' });
    const { id: theirs } = await t.addProject({ maintainer: outsider }, { name: 'Other' });
    for (const project of [id, theirs]) {
      const hidden = [
        () => outsider.api.document(project, doc.id),
        () => outsider.api.documentVersions(project, doc.id),
        () => outsider.api.documentVersion(project, doc.id, 1),
        () => outsider.api.saveDocument(project, doc.id, { version: 1, content: 'x' }),
        () => outsider.api.updateDocument(project, doc.id, { name: 'b.txt' }),
        () => outsider.api.deleteDocument(project, doc.id),
        () => outsider.api.createDocument(project, { name: 'b.txt', folderId: folder.id }),
        () => outsider.api.createFolder(project, { name: 'b', parentId: folder.id }),
        () => outsider.api.renameFolder(project, folder.id, { name: 'b' }),
        () => outsider.api.deleteFolder(project, folder.id),
      ];
      for (const call of hidden) expect(await statusOf(call())).toBe(404);
    }
    expect(await statusOf(outsider.api.documents(id))).toBe(404);
    expect((await outsider.api.documents(theirs)).documents).toEqual([]);
  });
});

describe('folders', () => {
  test('can be nested, and are only deleted when empty', async () => {
    const id = await team();
    const specs = await aarav.api.createFolder(id, { name: 'Specs' });
    const api = await aarav.api.createFolder(id, { name: 'API', parentId: specs.id });
    expect(await codeOf(aarav.api.createFolder(id, { name: 'specs' }))).toBe('name_taken');
    const doc = await aarav.api.createDocument(id, { name: 'a.txt', folderId: api.id });

    expect(await codeOf(neha.api.deleteFolder(id, specs.id))).toBe('not_empty');
    expect(await codeOf(neha.api.deleteFolder(id, api.id))).toBe('not_empty');
    await aarav.api.deleteDocument(id, doc.id);
    await dev.api.deleteFolder(id, api.id);
    await dev.api.renameFolder(id, specs.id, { name: 'Plans' });
    expect((await sam.api.documents(id)).folders).toEqual([{ id: specs.id, name: 'Plans', parentId: null }]);
  });

  test('go with their project', async () => {
    const id = await team();
    const folder = await aarav.api.createFolder(id, { name: 'Specs' });
    await aarav.api.createDocument(id, { name: 'a.txt', folderId: folder.id });
    await neha.api.deleteProject(id, { confirmName: 'Delivery Tracker' });
    expect(await t.db.select().from(documentVersions)).toEqual([]);
  });
});
