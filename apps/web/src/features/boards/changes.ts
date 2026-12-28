import { maxElementLength, type BoardElement } from '@cadence/contracts';

type Versioned = Pick<BoardElement, 'id' | 'version' | 'versionNonce' | 'isDeleted'>;

const versionOf = ({ version, versionNonce }: Versioned) => `${version}:${versionNonce}`;

/** Which version of each shape the server has, as far as this browser knows. */
export function createChanges() {
  let known = new Map<string, string>();
  /** Shapes the server knows that were on the canvas when we last looked. */
  let shown = new Set<string>();

  return {
    /** Starts over with everything the server has. */
    reset(elements: readonly Versioned[]) {
      known = new Map();
      shown = new Set();
      this.received(elements);
    },
    received(elements: readonly Versioned[]) {
      for (const element of elements) known.set(element.id, versionOf(element));
    },
    /** What the server doesn't have yet. */
    pending<T extends Versioned>(scene: readonly T[]): T[] {
      return scene.filter((element) => {
        const version = known.get(element.id);
        // A shape that came and went before anyone heard of it needs no mention.
        return version === undefined ? !element.isDeleted : version !== versionOf(element);
      });
    },
    /**
     * Whether shapes disappeared without being deleted. Dropping a drawing's file on the canvas does that: it
     * replaces the scene, but only here.
     */
    lost(scene: readonly Versioned[]): boolean {
      const present = new Set(scene.map(({ id }) => id));
      const isLost = [...shown].some((id) => !present.has(id));
      shown = new Set([...present].filter((id) => known.has(id)));
      return isLost;
    },
  };
}

const messageLength = 1024 * 1024;

/** Splits shapes into messages the server accepts. A shape that is too large for any is left out. */
export function toMessages(elements: readonly unknown[]): { messages: string[]; tooLarge: number } {
  const messages: string[] = [];
  let parts: string[] = [];
  let length = 0;
  let tooLarge = 0;
  const finish = () => {
    if (parts.length) messages.push(`{"type":"scene","elements":[${parts.join(',')}]}`);
    parts = [];
    length = 0;
  };
  for (const element of elements) {
    const json = JSON.stringify(element);
    if (json.length > maxElementLength) {
      tooLarge++;
      continue;
    }
    if (length + json.length > messageLength) finish();
    parts.push(json);
    length += json.length;
  }
  finish();
  return { messages, tooLarge };
}
