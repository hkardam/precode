import { describe, expect, test } from 'bun:test';
import { ApiError, type SaveSolutionInput, type Section } from '@precode/contracts';
import { SolutionDraft } from './solution-draft.ts';

const text = (body: string): Section[] => [{ id: 'a', title: 'Approach', type: 'text', body }];
const bodyOf = (sections: Section[]) => (sections[0]?.type === 'text' ? sections[0].body : null);
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A stand-in server that enforces versions the way the real one does. */
function server() {
  const saves: string[] = [];
  let version = 1;
  let failNext: ApiError | null = null;
  let latency = 0;
  return {
    saves,
    fail: (error: ApiError) => (failNext = error),
    slow: (ms: number) => (latency = ms),
    someoneElseSaves: () => ++version,
    save: async (input: SaveSolutionInput) => {
      if (latency) await wait(latency);
      if (failNext) {
        const error = failNext;
        failNext = null;
        throw error;
      }
      if (input.version !== version) throw new ApiError(409, 'stale_version', 'Changed elsewhere');
      saves.push(bodyOf(input.sections)!);
      return { version: ++version };
    },
  };
}
const draftFor = (backend: ReturnType<typeof server>) =>
  new SolutionDraft({ sections: text('start'), version: 1, save: backend.save, delay: 10, retryDelay: 20 });

describe('autosave', () => {
  test('waits for a pause in typing, then saves once', async () => {
    const backend = server();
    const draft = draftFor(backend);
    draft.edit(() => text('a'));
    draft.edit(() => text('ab'));
    expect(draft.getState().status).toBe('unsaved');
    await wait(40);
    expect(backend.saves).toEqual(['ab']);
    expect(draft.getState().status).toBe('saved');
  });

  test('typing during a save is saved afterwards, in order', async () => {
    const backend = server();
    backend.slow(20);
    const draft = draftFor(backend);
    draft.edit(() => text('one'));
    const flushed = draft.flush();
    await wait(5);
    draft.edit(() => text('two'));
    expect(await flushed).toBe(3);
    expect(backend.saves).toEqual(['one', 'two']);
    expect(bodyOf(draft.getState().sections)).toBe('two');
  });

  test('flush with nothing to save does not call the server', async () => {
    const backend = server();
    expect(await draftFor(backend).flush()).toBe(1);
    expect(backend.saves).toEqual([]);
  });
});

describe('when saving goes wrong', () => {
  test('a conflict keeps the local text and stops saving until it is settled', async () => {
    const backend = server();
    const draft = draftFor(backend);
    backend.someoneElseSaves();
    draft.edit(() => text('mine'));
    await wait(30);
    expect(draft.getState().status).toBe('conflict');

    draft.edit(() => text('mine, longer'));
    await wait(30);
    expect(backend.saves).toEqual([]);
    expect(bodyOf(draft.getState().sections)).toBe('mine, longer');
    await expect(draft.flush()).rejects.toThrow();

    draft.replace(text('theirs'), 2);
    draft.edit(() => text('theirs plus mine'));
    expect(await draft.flush()).toBe(3);
  });

  test('retries by itself after losing the connection', async () => {
    const backend = server();
    const draft = draftFor(backend);
    backend.fail(new ApiError(0, 'offline', 'Offline'));
    draft.edit(() => text('kept'));
    await wait(15);
    expect(draft.getState()).toMatchObject({ status: 'failed', error: 'Offline' });
    await wait(50);
    expect(backend.saves).toEqual(['kept']);
    expect(draft.getState().status).toBe('saved');
  });

  test('flush reports the failure, so nothing is submitted half-saved', async () => {
    const backend = server();
    const draft = draftFor(backend);
    backend.fail(new ApiError(400, 'invalid', 'Too long'));
    draft.edit(() => text('x'));
    await expect(draft.flush()).rejects.toThrow('Too long');
  });
});

describe('updates from the server', () => {
  test('are taken when there is no local text to lose, and ignored otherwise', () => {
    const draft = draftFor(server());
    draft.accept(text('newer'), 2);
    expect(bodyOf(draft.getState().sections)).toBe('newer');
    draft.accept(text('older'), 1);
    expect(bodyOf(draft.getState().sections)).toBe('newer');
    draft.edit(() => text('typing'));
    draft.accept(text('newest'), 3);
    expect(bodyOf(draft.getState().sections)).toBe('typing');
  });
});
