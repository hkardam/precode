import {
  ApiError,
  boardClosed,
  boardFileSchema,
  fromBoardSchema,
  maxBoardFileBytes,
  type BoardElement,
  type BoardPerson,
  type BoardPointer,
  type FromBoard,
  type ToBoard,
} from '@cadence/contracts';
import {
  CaptureUpdateAction,
  isInvisiblySmallElement,
  reconcileElements,
  restoreElements,
} from '@excalidraw/excalidraw';
import type { BinaryFileData, Collaborator, ExcalidrawImperativeAPI, SocketId } from '@excalidraw/excalidraw/types';
import { api, messageOf, queries, queryClient } from '../../lib/api.ts';
import { showToast } from '../../lib/toast.ts';
import { createChanges, toMessages } from './changes.ts';

const sendEvery = 50;
const pointEvery = 40;
const pingEvery = 20_000;
/** Without an answer to a ping for this long, the connection is dead, even if the browser hasn't noticed. */
const answerWithin = 10_000;
const longestWait = 15_000;

// See vite.config.ts. Cookies don't look at the port, so the session goes along.
const liveOrigin = import.meta.env.DEV
  ? `http://${location.hostname}:${import.meta.env.DEV_API_PORT}`
  : location.origin;

/** Offline means it was live before, and is trying to be again. */
export type BoardStatus = 'connecting' | 'live' | 'offline';

export interface BoardEvents {
  onStatus: (status: BoardStatus) => void;
  onPeople: (people: BoardPerson[]) => void;
  onAccess: (canDraw: boolean) => void;
  /** The board was deleted, or this person may not open it any more. */
  onGone: () => void;
}

export type LiveBoard = ReturnType<typeof joinBoard>;
type SceneElement = ReturnType<ExcalidrawImperativeAPI['getSceneElementsIncludingDeleted']>[number];

/** Keeps an Excalidraw canvas the same as everyone else's, and connects again whenever that breaks. */
export function joinBoard(boardId: string, canvas: ExcalidrawImperativeAPI, events: BoardEvents) {
  const changes = createChanges();
  const people = new Map<SocketId, Collaborator>();
  /** Pictures that are on the server. */
  let stored = new Set<string>();
  /** Pictures on their way in either direction, or that failed and would fail again. */
  const busy = new Set<string>();
  const uploading = new Set<string>();

  let socket: WebSocket | undefined;
  let me = '';
  let isLive = false;
  let wasLive = false;
  let canDraw = false;
  let hasLeft = false;
  let failures = 0;
  let sendTimer: ReturnType<typeof setTimeout> | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let answerTimer: ReturnType<typeof setTimeout> | undefined;
  let pointTimer: ReturnType<typeof setTimeout> | undefined;
  let nextPointer: BoardPointer | undefined;

  function connect() {
    clearTimeout(retryTimer);
    const opened = new WebSocket(`${liveOrigin.replace(/^http/, 'ws')}/api/boards/${boardId}/live`);
    socket = opened;
    opened.onmessage = ({ data }) => {
      if (socket !== opened) return;
      clearTimeout(answerTimer);
      const message = fromBoardSchema.safeParse(JSON.parse(String(data)));
      if (message.success) receive(message.data);
      else console.error('Cadence sent something this page doesn’t understand. Reload it.', message.error);
    };
    opened.onclose = ({ code }) => {
      if (socket === opened) void lost(code);
    };
  }

  /** Closing can take a while, or never finish on a dead connection, so this doesn't wait for it. */
  function reconnect() {
    const old = socket;
    socket = undefined;
    old?.close();
    void lost(1006);
  }

  async function lost(code: number) {
    clearTimeout(answerTimer);
    isLive = false;
    if (hasLeft) return;
    if (code === boardClosed.noAccess) return gone();
    events.onStatus(wasLive ? 'offline' : 'connecting');
    // The browser doesn't say why it couldn't connect, so ask in a way that does.
    try {
      await queryClient.fetchQuery({ ...queries.board(boardId), staleTime: 0, retry: false });
    } catch (error) {
      if (error instanceof ApiError && [401, 403, 404].includes(error.status)) return gone();
    }
    if (hasLeft) return;
    const wait = Math.min(500 * 2 ** failures++, longestWait) * (0.5 + Math.random() / 2);
    clearTimeout(retryTimer);
    retryTimer = setTimeout(connect, wait);
  }

  function gone() {
    if (hasLeft) return;
    leave();
    void queryClient.invalidateQueries({ queryKey: queries.boards().queryKey });
    events.onGone();
  }

  const send = (message: ToBoard) => socket?.send(JSON.stringify(message));
  const scene = () => canvas.getSceneElementsIncludingDeleted();

  function receive(message: FromBoard) {
    switch (message.type) {
      case 'init': {
        me = message.connection;
        canDraw = message.canDraw;
        stored = new Set(message.files);
        busy.clear();
        changes.reset(message.elements);
        merge(message.elements);
        const isFirst = !wasLive;
        isLive = wasLive = true;
        failures = 0;
        if (isFirst) canvas.scrollToContent(undefined, { fitToContent: true });
        events.onAccess(canDraw);
        events.onStatus('live');
        // What was drawn while there was no connection.
        flush();
        break;
      }
      case 'scene':
        changes.received(message.elements);
        merge(message.elements);
        break;
      case 'file':
        stored.add(message.id);
        fetchPictures();
        break;
      case 'people':
        showPeople(message.people);
        break;
      case 'pointer': {
        const id = message.connection as SocketId;
        const person = people.get(id);
        if (!person) break;
        const { x, y, tool, button, selected } = message.pointer;
        people.set(id, {
          ...person,
          pointer: { x, y, tool },
          button,
          selectedElementIds: Object.fromEntries(selected.map((element) => [element, true])),
        });
        canvas.updateScene({ collaborators: new Map(people) });
        break;
      }
      case 'access':
        canDraw = message.canDraw;
        events.onAccess(canDraw);
        break;
      case 'full':
        showToast('This whiteboard is full. What you just added is not saved, so delete something first.', 'error');
        break;
    }
  }

  /** Newer shapes replace ours. Ours stay where they are newer, or are being edited right now. */
  function merge(elements: readonly BoardElement[]) {
    // One by one, because restoring several together renumbers their order.
    const restored = elements.flatMap((element) => {
      try {
        return restoreElements([element as unknown as SceneElement], null);
      } catch {
        return [];
      }
    });
    canvas.updateScene({
      elements: reconcileElements(
        scene() as Parameters<typeof reconcileElements>[0],
        restored as unknown as Parameters<typeof reconcileElements>[1],
        canvas.getAppState(),
      ),
      // Undo only takes back what this person did.
      captureUpdate: CaptureUpdateAction.NEVER,
    });
    changes.lost(scene());
    fetchPictures();
  }

  function showPeople(here: BoardPerson[]) {
    const connections = new Set(here.map(({ connection }) => connection));
    for (const id of people.keys()) if (!connections.has(id)) people.delete(id);
    for (const { connection, user, isGuest } of here) {
      if (connection === me) continue;
      const id = connection as SocketId;
      people.set(id, { ...people.get(id), id: user.id, socketId: id, username: isGuest ? `${user.name} (guest)` : user.name });
    }
    canvas.updateScene({ collaborators: new Map(people) });
    events.onPeople(here);
  }

  // Shapes that are too small to see are clicks that slipped. Excalidraw drops them too.
  const pending = () =>
    changes.pending(scene()).filter((element) => element.isDeleted || !isInvisiblySmallElement(element));

  function flush() {
    clearTimeout(sendTimer);
    sendTimer = undefined;
    if (!isLive || !canDraw) return;
    // Starting over brings back what the server has, together with what is here now.
    if (changes.lost(scene())) return reconnect();
    const news = pending();
    if (news.length) {
      const { messages, tooLarge } = toMessages(news);
      for (const message of messages) socket?.send(message);
      changes.received(news as unknown as BoardElement[]);
      if (tooLarge) showToast('One of the shapes is too large to save.', 'error');
    }
    uploadPictures();
  }

  const pictures = () =>
    scene().flatMap((element) =>
      element.type === 'image' && !element.isDeleted && element.fileId ? [element.fileId] : [],
    );

  function uploadPictures() {
    const files = canvas.getFiles();
    for (const id of pictures()) {
      const file = files[id];
      if (file && !stored.has(id) && !busy.has(id)) void upload(id, file);
    }
  }

  async function upload(id: string, { mimeType, dataURL }: BinaryFileData) {
    busy.add(id);
    const picture = boardFileSchema.safeParse({ mimeType, dataURL });
    if (!picture.success) {
      const isLarge = dataURL.length > maxBoardFileBytes;
      showToast(isLarge ? 'That picture is over 4 MB, so others can’t see it.' : 'That picture can’t be saved.', 'error');
      return;
    }
    uploading.add(id);
    try {
      await api.saveBoardFile(boardId, id, picture.data);
      stored.add(id);
      busy.delete(id);
    } catch (error) {
      // Without a connection, it is sent again after reconnecting.
      const isTemporary = error instanceof ApiError && (error.status === 0 || error.status >= 500);
      if (isTemporary) setTimeout(() => (busy.delete(id), changed()), 5000);
      else showToast(`The picture was not saved. ${messageOf(error)}`, 'error');
    } finally {
      uploading.delete(id);
    }
  }

  function fetchPictures() {
    const files = canvas.getFiles();
    for (const id of new Set(pictures())) {
      if (!files[id] && stored.has(id) && !busy.has(id)) void fetchPicture(id);
    }
  }

  async function fetchPicture(id: string) {
    busy.add(id);
    try {
      const file = await api.boardFile(boardId, id);
      busy.delete(id);
      if (!hasLeft) canvas.addFiles([{ ...file, id, created: Date.now() } as BinaryFileData]);
    } catch {
      setTimeout(() => {
        busy.delete(id);
        if (!hasLeft && isLive) fetchPictures();
      }, 5000);
    }
  }

  function changed() {
    if (!hasLeft) sendTimer ??= setTimeout(flush, sendEvery);
  }

  function pointed({ pointer, button }: { pointer: { x: number; y: number; tool: 'pointer' | 'laser' }; button: 'up' | 'down' }) {
    const { x, y, tool } = pointer;
    const selected = Object.keys(canvas.getAppState().selectedElementIds).slice(0, 200);
    nextPointer = { x, y, tool, button, selected };
    pointTimer ??= setTimeout(() => {
      pointTimer = undefined;
      if (isLive && nextPointer) send({ type: 'pointer', pointer: nextPointer });
    }, pointEvery);
  }

  const ping = setInterval(() => {
    if (!isLive) return;
    send({ type: 'ping' });
    clearTimeout(answerTimer);
    answerTimer = setTimeout(reconnect, answerWithin);
  }, pingEvery);

  function online() {
    if (isLive || hasLeft || socket?.readyState === WebSocket.CONNECTING) return;
    failures = 0;
    connect();
  }

  function beforeUnload(event: BeforeUnloadEvent) {
    flush();
    if (canDraw && ((!isLive && wasLive && pending().length) || uploading.size)) event.preventDefault();
  }

  function leave() {
    if (hasLeft) return;
    flush();
    hasLeft = true;
    for (const timer of [sendTimer, retryTimer, answerTimer, pointTimer]) clearTimeout(timer);
    clearInterval(ping);
    removeEventListener('online', online);
    removeEventListener('beforeunload', beforeUnload);
    socket?.close();
  }

  addEventListener('online', online);
  addEventListener('beforeunload', beforeUnload);
  connect();

  return { changed, pointed, leave };
}
