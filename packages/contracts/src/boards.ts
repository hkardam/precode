import { z } from 'zod';
import { userRefSchema } from './models.ts';

const boardName = z.string().trim().min(1).max(120);

export const createBoardSchema = z.object({ name: boardName });
export type CreateBoardInput = z.input<typeof createBoardSchema>;

export const updateBoardSchema = z.object({ name: boardName });
export type UpdateBoardInput = z.input<typeof updateBoardSchema>;

export const boardSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  project: z.object({ id: z.uuid(), name: z.string() }),
  createdBy: userRefSchema,
  updatedAt: z.iso.datetime(),
  can: z.object({ draw: z.boolean(), rename: z.boolean(), delete: z.boolean() }),
});
export type Board = z.infer<typeof boardSchema>;

export const projectBoardsSchema = z.object({
  boards: z.array(boardSchema),
  can: z.object({ create: z.boolean() }),
});
export type ProjectBoards = z.infer<typeof projectBoardsSchema>;

// Pictures

export const maxBoardFileBytes = 4 * 1024 * 1024;
/** Of one board's pictures together. */
export const maxBoardFilesBytes = 50 * 1024 * 1024;

const pictureTypes = ['png', 'jpeg', 'jfif', 'gif', 'webp', 'bmp', 'x-icon', 'avif', 'svg+xml'].map(
  (type) => `image/${type}`,
);

/** Base64 makes four characters of three bytes. */
export const maxDataUrlLength = Math.ceil(maxBoardFileBytes / 3) * 4 + 100;

export const boardFileSchema = z
  .object({ mimeType: z.enum(pictureTypes), dataURL: z.string().max(maxDataUrlLength, 'A picture can be up to 4 MB') })
  .refine(
    ({ mimeType, dataURL }) => {
      const start = `data:${mimeType};base64,`;
      return dataURL.startsWith(start) && /^[A-Za-z\d+/]*={0,2}$/.test(dataURL.slice(start.length));
    },
    { message: 'This is not a picture', path: ['dataURL'] },
  );
export type BoardFile = z.infer<typeof boardFileSchema>;

export const boardFileIdSchema = z.string().regex(/^[\w-]{1,64}$/);

// Live drawing. Both sides send JSON over a WebSocket at /api/boards/:id/live.

export const maxElementLength = 1024 * 1024;
/** Of a board's shapes as JSON, without its pictures. */
export const maxBoardLength = 8 * 1024 * 1024;
export const maxLiveMessageBytes = 4 * 1024 * 1024;

/** The parts of an Excalidraw shape that merging needs. The rest is passed on as it is. */
export const boardElementSchema = z.looseObject({
  id: z.string().min(1).max(100),
  // Not "iframe" or "magicframe", which hold a page of their own.
  type: z.enum(['rectangle', 'diamond', 'ellipse', 'arrow', 'line', 'freedraw', 'text', 'image', 'frame', 'embeddable']),
  version: z.number().int().nonnegative(),
  versionNonce: z.number().int(),
  isDeleted: z.boolean(),
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
});
export type BoardElement = z.infer<typeof boardElementSchema>;

/** The same rule as Excalidraw's own reconcileElements, so that the server and every browser agree. */
export const isNewer = (
  a: Pick<BoardElement, 'version' | 'versionNonce'>,
  b: Pick<BoardElement, 'version' | 'versionNonce'>,
) => a.version > b.version || (a.version === b.version && a.versionNonce < b.versionNonce);

const pointerSchema = z.object({
  x: z.number(),
  y: z.number(),
  tool: z.enum(['pointer', 'laser']),
  button: z.enum(['up', 'down']),
  selected: z.array(z.string().max(100)).max(200),
});
export type BoardPointer = z.infer<typeof pointerSchema>;

export const toBoardSchema = z.discriminatedUnion('type', [
  // Shapes are checked one by one, so a broken one doesn't hold back the others.
  z.object({ type: z.literal('scene'), elements: z.array(z.unknown()) }),
  z.object({ type: z.literal('pointer'), pointer: pointerSchema }),
  z.object({ type: z.literal('ping') }),
]);
export type ToBoard = z.infer<typeof toBoardSchema>;

/** One open window. Someone with two windows is here twice. */
const boardPersonSchema = z.object({ connection: z.string(), user: userRefSchema });
export type BoardPerson = z.infer<typeof boardPersonSchema>;

export const fromBoardSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('init'),
    connection: z.string(),
    canDraw: z.boolean(),
    elements: z.array(boardElementSchema),
    /** Ids of the pictures the server has. */
    files: z.array(z.string()),
  }),
  z.object({ type: z.literal('scene'), elements: z.array(boardElementSchema) }),
  z.object({ type: z.literal('file'), id: z.string() }),
  z.object({ type: z.literal('people'), people: z.array(boardPersonSchema) }),
  z.object({ type: z.literal('pointer'), connection: z.string(), pointer: pointerSchema }),
  z.object({ type: z.literal('access'), canDraw: z.boolean() }),
  /** Some shapes were not kept, because the board has reached its limit. */
  z.object({ type: z.literal('full') }),
  z.object({ type: z.literal('pong') }),
]);
export type FromBoard = z.infer<typeof fromBoardSchema>;

/** Why the server closed a connection for good. After any other code, clients connect again. */
export const boardClosed = { noAccess: 4403 } as const;
