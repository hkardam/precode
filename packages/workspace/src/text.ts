/** Null when the bytes are not UTF-8 text, such as an image. A byte order mark is kept, so saving doesn't drop it. */
export function decodeText(bytes: Uint8Array): string | null {
  if (bytes.includes(0)) return null;
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return null;
  }
}
