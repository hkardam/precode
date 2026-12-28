import {
  boardClosed,
  boardElementSchema,
  isNewer,
  maxBoardLength,
  maxElementLength,
  maxLiveMessageBytes,
  toBoardSchema,
  type BoardElement,
  type FromBoard,
  type ToBoard,
} from '@cadence/contracts';
import type { ServerWebSocket, WebSocketHandler } from 'bun';
import { eq } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { boardFiles, boards } from '../../db/schema.ts';
import type { Credentials } from '../auth/routes.ts';

const recheckEvery = 30_000;
const retrySaveAfter = 10_000;
/** Deleted shapes are kept this long, so that a browser that was away can't bring them back. */
const forgetDeletedAfter = 7 * 24 * 60 * 60 * 1000;

export interface ConnectionData {
  boardId: string;
  /** Null for someone who came by the link. */
  projectId: string | null;
  user: { id: string; name: string };
  credentials: Credentials;
  /** What this person may do now. Null when they may not open the board any more. */
  access: () => Promise<{ draw: boolean } | null>;
  connection?: Connection;
}

type Socket = ServerWebSocket<ConnectionData>;

interface Connection {
  id: string;
  socket: Socket;
  room: Room;
  canDraw: boolean;
  /** False until it has been sent the whole board. */
  isReady: boolean;
  /** Checks run one after another, so an old answer never replaces a newer one. */
  checking: Promise<void>;
}

interface StoredElement {
  version: number;
  versionNonce: number;
  json: string;
}

/** A board that someone has open. The database follows a moment later. */
interface Room {
  boardId: string;
  connections: Set<Connection>;
  elements: Map<string, StoredElement>;
  files: Set<string>;
  length: number;
  isDirty: boolean;
  loaded: Promise<void>;
  saving: Promise<void>;
  timer: ReturnType<typeof setTimeout> | undefined;
}

export type LiveBoards = ReturnType<typeof createLiveBoards>;

/** Boards are merged in memory, so everyone on a board has to reach the same server process. */
export function createLiveBoards({
  db,
  logError = console.error,
  saveAfter = 2000,
}: {
  db: Db;
  logError?: (error: unknown) => void;
  saveAfter?: number;
}) {
  const rooms = new Map<string, Room>();
  let isStopping = false;

  function roomFor(boardId: string): Room {
    const open = rooms.get(boardId);
    if (open) return open;
    const room: Room = {
      boardId,
      connections: new Set(),
      elements: new Map(),
      files: new Set(),
      length: 0,
      isDirty: false,
      loaded: Promise.resolve(),
      saving: Promise.resolve(),
      timer: undefined,
    };
    room.loaded = load(room);
    rooms.set(boardId, room);
    return room;
  }

  async function load(room: Room): Promise<void> {
    const files = await db
      .select({ id: boardFiles.fileId })
      .from(boardFiles)
      .where(eq(boardFiles.boardId, room.boardId));
    const [row] = await db.select({ elements: boards.elements }).from(boards).where(eq(boards.id, room.boardId));
    for (const { id } of files) room.files.add(id);
    const oldest = Date.now() - forgetDeletedAfter;
    for (const element of JSON.parse(row?.elements ?? '[]') as BoardElement[]) {
      if (element.isDeleted && !(Number(element.updated) > oldest)) continue;
      store(room, element, JSON.stringify(element));
    }
  }

  function store(room: Room, { id, version, versionNonce }: BoardElement, json: string) {
    room.length += json.length - (room.elements.get(id)?.json.length ?? 0);
    room.elements.set(id, { version, versionNonce, json });
  }

  const sceneOf = (parts: string[]) => `{"type":"scene","elements":[${parts.join(',')}]}`;
  const send = ({ socket }: Connection, message: FromBoard) => void socket.send(JSON.stringify(message));

  function broadcast(room: Room, message: string, except?: Connection) {
    for (const connection of room.connections) {
      if (connection !== except && connection.isReady) connection.socket.send(message);
    }
  }

  function tellWhoIsHere(room: Room) {
    const people = [...room.connections]
      .filter(({ isReady }) => isReady)
      .map(({ id, socket }) => ({ connection: id, user: socket.data.user, isGuest: !socket.data.projectId }));
    broadcast(room, JSON.stringify({ type: 'people', people } satisfies FromBoard));
  }

  /** Finds out again what someone may do, and closes the connection when that is nothing. */
  function check(connection: Connection): Promise<void> {
    const { socket } = connection;
    connection.checking = connection.checking.then(async () => {
      try {
        const access = await socket.data.access();
        if (!access) {
          // At once, because messages can still arrive while a connection closes.
          connection.canDraw = false;
          leave(connection);
          socket.close(boardClosed.noAccess, 'No access');
        } else if (access.draw !== connection.canDraw) {
          connection.canDraw = access.draw;
          if (connection.isReady) send(connection, { type: 'access', canDraw: access.draw });
        }
      } catch (error) {
        logError(error);
      }
    });
    return connection.checking;
  }

  async function join(socket: Socket): Promise<void> {
    if (isStopping) return socket.close(1012, 'Restarting');
    const room = roomFor(socket.data.boardId);
    const connection: Connection = {
      id: crypto.randomUUID(),
      socket,
      room,
      canDraw: false,
      isReady: false,
      checking: Promise.resolve(),
    };
    socket.data.connection = connection;
    room.connections.add(connection);
    try {
      await room.loaded;
    } catch (error) {
      logError(error);
      // The next one to connect tries to load it again.
      if (rooms.get(room.boardId) === room) rooms.delete(room.boardId);
      return socket.close(1011, 'Could not load');
    }
    // Again, now that it is in the room: they may have been removed since the request was let in.
    await check(connection);
    if (!room.connections.has(connection)) return;

    const { id, canDraw } = connection;
    const start = JSON.stringify({ type: 'init', connection: id, canDraw, files: [...room.files] });
    const elements = [...room.elements.values()].map(({ json }) => json).join(',');
    socket.send(`${start.slice(0, -1)},"elements":[${elements}]}`);
    connection.isReady = true;
    tellWhoIsHere(room);
  }

  function leave(connection: Connection) {
    const { room } = connection;
    if (!room.connections.delete(connection)) return;
    if (connection.isReady) tellWhoIsHere(room);
    if (!room.connections.size) void save(room);
  }

  function draw(connection: Connection, given: unknown[]) {
    const { room } = connection;
    const accepted: string[] = [];
    /** Newer than what this browser sent, so it has to catch up. */
    const outdated: string[] = [];
    let isFull = false;
    for (const candidate of given) {
      const parsed = boardElementSchema.safeParse(candidate);
      if (!parsed.success) continue;
      const element = parsed.data;
      const current = room.elements.get(element.id);
      if (current && !isNewer(element, current)) {
        if (isNewer(current, element)) outdated.push(current.json);
        continue;
      }
      const json = JSON.stringify(element);
      const growth = json.length - (current?.json.length ?? 0);
      // A full board can still be made smaller.
      if (json.length > maxElementLength || (growth > 0 && !element.isDeleted && room.length + growth > maxBoardLength)) {
        isFull = true;
        continue;
      }
      store(room, element, json);
      accepted.push(json);
    }
    if (accepted.length) {
      broadcast(room, sceneOf(accepted), connection);
      room.isDirty = true;
      saveSoon(room, saveAfter);
    }
    if (outdated.length) connection.socket.send(sceneOf(outdated));
    if (isFull) send(connection, { type: 'full' });
  }

  function saveSoon(room: Room, after: number) {
    room.timer ??= setTimeout(() => void save(room), after);
  }

  async function save(room: Room): Promise<void> {
    clearTimeout(room.timer);
    room.timer = undefined;
    room.saving = room.saving.then(async () => {
      if (!room.isDirty) return;
      room.isDirty = false;
      const elements = `[${[...room.elements.values()].map(({ json }) => json).join(',')}]`;
      try {
        await db.update(boards).set({ elements, updatedAt: new Date() }).where(eq(boards.id, room.boardId));
      } catch (error) {
        logError(error);
        room.isDirty = true;
        if (!isStopping) saveSoon(room, retrySaveAfter);
      }
    });
    await room.saving;
    // Someone may have come back, or drawn more, while it was being saved.
    if (!room.connections.size && !room.isDirty && rooms.get(room.boardId) === room) rooms.delete(room.boardId);
  }

  function read(message: string | Buffer): ToBoard | null {
    try {
      return toBoardSchema.safeParse(JSON.parse(String(message))).data ?? null;
    } catch {
      return null;
    }
  }

  const websocket: WebSocketHandler<ConnectionData> = {
    maxPayloadLength: maxLiveMessageBytes,
    // A browser that reads too slowly is cut off and starts over, instead of filling the memory.
    backpressureLimit: 32 * 1024 * 1024,
    closeOnBackpressureLimit: true,
    idleTimeout: 60,
    open: (socket) => join(socket),
    close({ data }) {
      if (data.connection) leave(data.connection);
    },
    message({ data }, raw) {
      const { connection } = data;
      if (!connection?.isReady || !connection.room.connections.has(connection)) return;
      const message = read(raw);
      if (message?.type === 'scene' && connection.canDraw) draw(connection, message.elements);
      if (message?.type === 'ping') send(connection, { type: 'pong' });
      if (message?.type === 'pointer') {
        const { pointer } = message;
        const moved: FromBoard = { type: 'pointer', connection: connection.id, pointer };
        broadcast(connection.room, JSON.stringify(moved), connection);
      }
    },
  };

  /** Called after anything that may take access away. */
  async function recheck(affects: (data: ConnectionData) => boolean = () => true): Promise<void> {
    const connections = [...rooms.values()].flatMap((room) => [...room.connections]);
    await Promise.all(connections.filter(({ socket }) => affects(socket.data)).map(check));
  }

  // Also finds sessions that ran out.
  const rechecks = setInterval(() => void recheck(), recheckEvery);
  rechecks.unref();

  return {
    websocket,
    recheck,
    fileAdded(boardId: string, id: string) {
      const room = rooms.get(boardId);
      if (!room) return;
      room.files.add(id);
      broadcast(room, JSON.stringify({ type: 'file', id } satisfies FromBoard));
    },
    /** Saves every open board and lets everyone go. */
    async stop() {
      isStopping = true;
      clearInterval(rechecks);
      await Promise.all(
        [...rooms.values()].map((room) => {
          for (const { socket } of room.connections) socket.close(1012, 'Restarting');
          return save(room);
        }),
      );
    },
  };
}
