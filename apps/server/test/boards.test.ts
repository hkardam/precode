import type { BoardElement, FromBoard } from '@cadence/contracts';
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test';
import { eq, sql } from 'drizzle-orm';
import { boards } from '../src/db/schema.ts';
import { createLiveBoards } from '../src/modules/boards/live.ts';
import { failure, startTestApp, webOrigin } from './harness.ts';

type App = Awaited<ReturnType<typeof startTestApp>>;
type Person = Awaited<ReturnType<App['addUser']>>;
let t: App;
let server: ReturnType<typeof serve>;
let neha: Person;
let aarav: Person;
let dev: Person;
let sam: Person;
let outsider: Person;

const serve = () =>
  Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch: (request, self) => t.app.fetch(request, { server: self }),
    websocket: t.live.websocket,
  });

beforeAll(async () => {
  t = await startTestApp('boards');
  server = serve();
  [neha, aarav, dev, sam, outsider] = [
    await t.addUser('Neha'),
    await t.addUser('Aarav'),
    await t.addUser('Dev'),
    await t.addUser('Sam'),
    await t.addUser('Olga'),
  ];
});
const open: WebSocket[] = [];
afterEach(async () => {
  for (const socket of open.splice(0)) socket.close();
  expect(t.errors.splice(0)).toEqual([]);
  await t.db.execute(sql`truncate projects cascade`);
});
afterAll(async () => {
  await t.live.stop();
  // Not awaited: Bun 1.3 never settles this once a WebSocket has been open.
  void server.stop(true);
  await t.stop();
});

async function setUp() {
  const project = await t.addProject({ maintainer: neha, developer: [aarav, dev], guest: sam });
  const board = await aarav.api.createBoard(project.id, { name: ' Ideas ' });
  return { project, board };
}

const statusOf = async (call: Promise<unknown>) => (await failure(call)).status;

const shape = (id: string, version = 1, more: Partial<BoardElement> = {}): BoardElement => ({
  id,
  type: 'rectangle',
  version,
  versionNonce: 5,
  isDeleted: false,
  x: 0,
  y: 0,
  width: 10,
  height: 10,
  updated: Date.now(),
  ...more,
});

type Of<T extends FromBoard['type']> = Extract<FromBoard, { type: T }>;

/** Joins a board as a browser would, and remembers everything it is sent. */
async function join(person: Person, boardId: string) {
  const headers = { cookie: person.cookie(), origin: webOrigin };
  const socket = new WebSocket(`ws://127.0.0.1:${server.port}/api/boards/${boardId}/live`, { headers } as never);
  open.push(socket);
  const inbox: FromBoard[] = [];
  let wake = () => {};
  const closed = new Promise<number>((resolve) => (socket.onclose = ({ code }) => resolve(code)));
  socket.onmessage = ({ data }) => {
    inbox.push(JSON.parse(String(data)));
    wake();
  };
  /** The next message of this type. Earlier ones are skipped. */
  async function next<T extends FromBoard['type']>(type: T): Promise<Of<T>> {
    const until = Date.now() + 3000;
    for (;;) {
      const at = inbox.findIndex((message) => message.type === type);
      if (at >= 0) return inbox.splice(0, at + 1).at(-1) as Of<T>;
      if (Date.now() > until) throw new Error(`${person.name} was never sent “${type}”`);
      await Promise.race([new Promise<void>((resolve) => (wake = resolve)), Bun.sleep(100)]);
    }
  }
  const init = await next('init');
  return {
    init,
    next,
    closed,
    inbox,
    close: () => socket.close(),
    send: (message: unknown) => socket.send(JSON.stringify(message)),
    draw: (...elements: unknown[]) => socket.send(JSON.stringify({ type: 'scene', elements })),
    /** Everything sent before this has been handled once it returns. */
    async settle() {
      socket.send(JSON.stringify({ type: 'ping' }));
      await next('pong');
    },
  };
}

const saved = async (id: string): Promise<BoardElement[]> => {
  const [row] = await t.db.select().from(boards).where(eq(boards.id, id));
  return JSON.parse(row!.elements);
};

async function savedOnceEmpty(id: string, isDone: (elements: BoardElement[]) => boolean) {
  for (let tries = 0; tries < 60; tries++) {
    const elements = await saved(id);
    if (isDone(elements)) return elements;
    await Bun.sleep(25);
  }
  throw new Error('The board was not saved');
}

describe('whiteboards', () => {
  test('belong to a project, and only its people see them', async () => {
    const { project, board } = await setUp();
    expect(board).toMatchObject({ name: 'Ideas', project: { id: project.id }, createdBy: { name: 'Aarav' } });
    expect(await sam.api.boards()).toMatchObject([{ id: board.id, can: { draw: false, rename: false, delete: false } }]);
    expect((await dev.api.projectBoards(project.id)).can.create).toBe(true);
    expect((await sam.api.projectBoards(project.id)).can.create).toBe(false);

    expect(await outsider.api.boards()).toEqual([]);
    const calls = [
      () => outsider.api.board(board.id),
      () => outsider.api.projectBoards(project.id),
      () => outsider.api.updateBoard(board.id, { name: 'Mine' }),
      () => outsider.api.deleteBoard(board.id),
      () => outsider.api.boardFile(board.id, 'a'),
    ];
    for (const call of calls) expect(await statusOf(call())).toBe(404);
  });

  test('guests only look, and only the creator or a maintainer deletes', async () => {
    const { project, board } = await setUp();
    expect(await statusOf(sam.api.createBoard(project.id, { name: 'No' }))).toBe(403);
    expect(await statusOf(sam.api.updateBoard(board.id, { name: 'No' }))).toBe(403);
    expect((await dev.api.updateBoard(board.id, { name: 'Plan' })).name).toBe('Plan');
    expect(await statusOf(dev.api.deleteBoard(board.id))).toBe(403);
    await neha.api.deleteBoard(board.id);
    expect(await statusOf(aarav.api.board(board.id))).toBe(404);
  });

  test('pictures are kept once, and guests can’t add any', async () => {
    const { board } = await setUp();
    const file = { mimeType: 'image/png', dataURL: 'data:image/png;base64,AAAA' };
    const live = await join(dev, board.id);
    await aarav.api.saveBoardFile(board.id, 'abc', file);
    expect((await live.next('file')).id).toBe('abc');
    await dev.api.saveBoardFile(board.id, 'abc', { ...file, dataURL: 'data:image/png;base64,BBBB' });
    expect(await sam.api.boardFile(board.id, 'abc')).toEqual(file);
    expect((await join(sam, board.id)).init.files).toEqual(['abc']);
    expect(await statusOf(sam.api.saveBoardFile(board.id, 'def', file))).toBe(403);
    expect(await statusOf(aarav.api.saveBoardFile(board.id, 'a b', file))).toBe(404);
  });

  test('a picture may be larger than other requests, up to its own limit', async () => {
    const { board } = await setUp();
    const picture = (bytes: number) => ({
      mimeType: 'image/png',
      dataURL: `data:image/png;base64,${Buffer.alloc(bytes).toString('base64')}`,
    });
    await aarav.api.saveBoardFile(board.id, 'large', picture(4 * 1024 * 1024));
    expect([400, 413]).toContain(await statusOf(aarav.api.saveBoardFile(board.id, 'huge', picture(5 * 1024 * 1024))));
    expect(await statusOf(aarav.api.updateBoard(board.id, { name: 'x'.repeat(3 * 1024 * 1024) }))).toBe(413);
  });
});

describe('drawing together', () => {
  test('everyone sees what the others draw, and it is saved', async () => {
    const { board } = await setUp();
    const [a, d, s] = [await join(aarav, board.id), await join(dev, board.id), await join(sam, board.id)];
    expect([a.init.canDraw, d.init.canDraw, s.init.canDraw]).toEqual([true, true, false]);

    a.draw(shape('one', 1, { type: 'text', text: 'Hi \0 \ud800 🎉' }));
    d.draw(shape('two'));
    expect((await d.next('scene')).elements).toMatchObject([{ id: 'one', text: 'Hi \0 \ud800 🎉' }]);
    expect((await a.next('scene')).elements).toMatchObject([{ id: 'two' }]);
    const seen = [...(await s.next('scene')).elements, ...(await s.next('scene')).elements];
    expect(seen.map(({ id }) => id).sort()).toEqual(['one', 'two']);

    for (const person of [a, d, s]) person.close();
    expect((await savedOnceEmpty(board.id, (all) => all.length === 2)).map(({ id }) => id).sort()).toEqual(['one', 'two']);
    const again = await join(neha, board.id);
    expect(again.init.elements.find(({ id }) => id === 'one')).toMatchObject({ text: 'Hi \0 \ud800 🎉' });
  });

  test('the newest version of a shape wins, and whoever is behind catches up', async () => {
    const { board } = await setUp();
    const [a, d] = [await join(aarav, board.id), await join(dev, board.id)];
    a.draw(shape('one', 5, { x: 50 }));
    await d.next('scene');
    d.draw(shape('one', 4, { x: 40 }));
    expect((await d.next('scene')).elements).toMatchObject([{ version: 5, x: 50 }]);

    // The same version from two people: the lower nonce wins, in either order.
    a.draw(shape('one', 6, { x: 60, versionNonce: 9 }));
    await d.next('scene');
    d.draw(shape('one', 6, { x: 61, versionNonce: 2 }));
    expect((await a.next('scene')).elements).toMatchObject([{ x: 61 }]);
    a.draw(shape('one', 6, { x: 60, versionNonce: 9 }));
    expect((await a.next('scene')).elements).toMatchObject([{ x: 61 }]);
    expect((await join(neha, board.id)).init.elements).toMatchObject([{ x: 61 }]);
  });

  test('two people drawing many shapes at once lose none', async () => {
    const { board } = await setUp();
    const [a, d] = [await join(aarav, board.id), await join(dev, board.id)];
    for (let i = 0; i < 100; i++) {
      a.draw(shape(`a${i}`));
      d.draw(shape(`d${i}`));
    }
    await Promise.all([a.settle(), d.settle()]);
    expect((await join(neha, board.id)).init.elements).toHaveLength(200);
  });

  test('guests can’t draw, whatever they send, and broken shapes are left out', async () => {
    const { board } = await setUp();
    const [a, s] = [await join(aarav, board.id), await join(sam, board.id)];
    s.draw(shape('guest'));
    await s.settle();
    s.send('nonsense');
    a.draw({ id: 'broken' }, shape('page', 1, { type: 'iframe' as never }), null, shape('fine'));
    expect((await s.next('scene')).elements).toMatchObject([{ id: 'fine' }]);
    expect((await join(dev, board.id)).init.elements).toMatchObject([{ id: 'fine' }]);
  });

  test('a board that is full says so', async () => {
    const { board } = await setUp();
    const a = await join(aarav, board.id);
    a.draw(shape('big', 1, { text: 'x'.repeat(1024 * 1024) }));
    await a.next('full');
    for (let i = 0; i < 9; i++) a.draw(shape(`part${i}`, 1, { text: 'x'.repeat(1000 * 1000) }));
    await a.next('full');
    expect((await join(dev, board.id)).init.elements).toHaveLength(8);
  });

  test('shows who is here and where they point', async () => {
    const { board } = await setUp();
    const a = await join(aarav, board.id);
    await a.next('people');
    const s = await join(sam, board.id);
    expect((await a.next('people')).people.map(({ user }) => user.name)).toEqual(['Aarav', 'Sam']);
    const pointer = { x: 1.5, y: -2, tool: 'pointer', button: 'up', selected: [] };
    s.send({ type: 'pointer', pointer });
    expect(await a.next('pointer')).toMatchObject({ connection: s.init.connection, pointer });
    s.close();
    expect((await a.next('people')).people.map(({ user }) => user.name)).toEqual(['Aarav']);
  });
});

describe('access to a live board', () => {
  test('is refused to other sites, outsiders and people who are not signed in', async () => {
    const { board } = await setUp();
    const url = `http://127.0.0.1:${server.port}/api/boards/${board.id}/live`;
    const status = async (headers: Record<string, string>) =>
      (
        await fetch(url, {
          headers: {
            connection: 'Upgrade',
            upgrade: 'websocket',
            'sec-websocket-version': '13',
            'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==',
            ...headers,
          },
        })
      ).status;
    expect(await status({ cookie: aarav.cookie(), origin: 'https://evil.test' })).toBe(403);
    expect(await status({ cookie: aarav.cookie() })).toBe(403);
    expect(await status({ origin: webOrigin })).toBe(401);
    expect(await status({ cookie: outsider.cookie(), origin: webOrigin })).toBe(404);
    expect((await fetch(url, { headers: { cookie: aarav.cookie(), origin: webOrigin } })).status).toBe(400);
  });

  test('ends at once for someone who is removed, and follows a change of role', async () => {
    const { project, board } = await setUp();
    const [a, d] = [await join(aarav, board.id), await join(dev, board.id)];
    await neha.api.updateMember(project.id, dev.id, { role: 'guest' });
    expect((await d.next('access')).canDraw).toBe(false);
    d.draw(shape('late'));
    await d.settle();
    await neha.api.updateMember(project.id, dev.id, { role: 'developer' });
    expect((await d.next('access')).canDraw).toBe(true);

    await neha.api.removeMember(project.id, dev.id);
    d.draw(shape('later'));
    expect(await d.closed).toBe(4403);
    a.draw(shape('mine'));
    await a.settle();
    expect((await join(neha, board.id)).init.elements).toMatchObject([{ id: 'mine' }]);
  });

  test('ends when the board or its project is deleted', async () => {
    const { project, board } = await setUp();
    const first = await join(dev, board.id);
    await aarav.api.deleteBoard(board.id);
    expect(await first.closed).toBe(4403);

    const other = await aarav.api.createBoard(project.id, { name: 'Other' });
    const second = await join(dev, other.id);
    second.draw(shape('one'));
    await second.settle();
    await neha.api.deleteProject(project.id, { confirmName: project.name });
    expect(await second.closed).toBe(4403);
  });

  test('ends when they sign out, but only in that browser', async () => {
    const { board } = await setUp();
    const [a, d] = [await join(aarav, board.id), await join(dev, board.id)];
    const lena = await t.addUser(`Lena${Date.now()}`);
    await t.db.execute(sql`insert into project_members (project_id, user_id, role) select project_id, ${lena.id}, 'developer' from boards where id = ${board.id}`);
    const l = await join(lena, board.id);
    await lena.api.logout();
    expect(await l.closed).toBe(4403);
    await Promise.all([a.settle(), d.settle()]);
  });
});

test('stopping the server saves what is drawn', async () => {
  const { board } = await setUp();
  const live = createLiveBoards({ db: t.db, saveAfter: 60_000 });
  const own = Bun.serve<Parameters<NonNullable<typeof live.websocket.open>>[0]['data']>({
    port: 0,
    fetch: (request, self) =>
      self.upgrade(request, {
        data: { boardId: board.id, projectId: 'p', user: aarav, credentials: {}, access: async () => ({ draw: true }) },
      })
        ? undefined
        : new Response(null, { status: 400 }),
    websocket: live.websocket,
  });
  const socket = new WebSocket(`ws://127.0.0.1:${own.port}`);
  await new Promise<void>((resolve) => {
    socket.onmessage = ({ data }) => {
      const { type } = JSON.parse(String(data));
      if (type === 'init') {
        socket.send(JSON.stringify({ type: 'scene', elements: [shape('last')] }));
        socket.send(JSON.stringify({ type: 'ping' }));
      }
      if (type === 'pong') resolve();
    };
  });
  expect(await saved(board.id)).toEqual([]);
  const code = new Promise<number>((resolve) => (socket.onclose = (event) => resolve(event.code)));
  await live.stop();
  expect(await saved(board.id)).toMatchObject([{ id: 'last' }]);
  expect(await code).toBe(1012);
  void own.stop(true);
});
