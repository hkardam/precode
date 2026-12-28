import { expect, test } from 'bun:test';
import { boardFileSchema, isNewer } from './boards.ts';

test('two versions of a shape always have one winner, whichever is asked first', () => {
  const older = { version: 1, versionNonce: 1 };
  const low = { version: 2, versionNonce: 5 };
  const high = { version: 2, versionNonce: 9 };
  expect([isNewer(low, older), isNewer(older, low)]).toEqual([true, false]);
  expect([isNewer(low, high), isNewer(high, low)]).toEqual([true, false]);
  expect(isNewer(low, low)).toBe(false);
});

test('only pictures are accepted, and only as what they say they are', () => {
  const accepts = (mimeType: string, dataURL: string) => boardFileSchema.safeParse({ mimeType, dataURL }).success;
  expect(accepts('image/png', 'data:image/png;base64,iVBORw0=')).toBe(true);
  expect(accepts('image/svg+xml', 'data:image/svg+xml;base64,PHN2Zz4=')).toBe(true);
  expect(accepts('text/html', 'data:text/html;base64,PGI+')).toBe(false);
  expect(accepts('image/png', 'data:text/html;base64,PGI+')).toBe(false);
  expect(accepts('image/png', 'data:image/png;base64,"><script>')).toBe(false);
  expect(accepts('image/png', 'https://example.com/a.png')).toBe(false);
});
