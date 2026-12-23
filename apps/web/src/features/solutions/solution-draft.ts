import { ApiError, type SaveSolutionInput, type Section } from '@precode/contracts';

export type DraftStatus = 'saved' | 'unsaved' | 'saving' | 'failed' | 'conflict';

export interface DraftState {
  sections: Section[];
  status: DraftStatus;
  error: string | null;
}

export interface SolutionDraftOptions {
  sections: Section[];
  version: number;
  save: (input: SaveSolutionInput) => Promise<{ version: number }>;
  delay?: number;
  retryDelay?: number;
}

/**
 * The text being written, and its autosave. One save runs at a time, and typing during a save
 * triggers another afterwards. If someone else saved first, it stops and keeps the local text.
 */
export class SolutionDraft {
  #state: DraftState;
  #version: number;
  #edits = 0;
  #savedEdits = 0;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #running: Promise<void> | null = null;
  readonly #save: SolutionDraftOptions['save'];
  readonly #delay: number;
  readonly #retryDelay: number;
  readonly #listeners = new Set<() => void>();

  constructor({ sections, version, save, delay = 800, retryDelay = 5000 }: SolutionDraftOptions) {
    this.#state = { sections, status: 'saved', error: null };
    this.#version = version;
    this.#save = save;
    this.#delay = delay;
    this.#retryDelay = retryDelay;
  }

  readonly getState = () => this.#state;

  readonly subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => void this.#listeners.delete(listener);
  };

  get hasUnsavedText() {
    return this.#edits !== this.#savedEdits;
  }

  edit(update: (sections: Section[]) => Section[]) {
    this.#edits++;
    const sections = update(this.#state.sections);
    if (this.#state.status === 'conflict') return this.#set({ sections });
    this.#set({ sections, status: this.#running ? 'saving' : 'unsaved', error: null });
    this.#schedule(this.#delay);
  }

  /** Saves anything outstanding and returns the version that is now on the server. */
  async flush(): Promise<number> {
    clearTimeout(this.#timer);
    if (this.#state.status === 'conflict') throw new ApiError(409, 'stale_version', this.#state.error ?? '');
    if (this.#running || this.hasUnsavedText) await this.#saveAll();
    return this.#version;
  }

  /** Takes a newer version from the server, unless that would discard local text. */
  accept(sections: Section[], version: number) {
    if (version > this.#version && !this.hasUnsavedText && !this.#running) this.replace(sections, version);
  }

  /** Drops local text in favour of the given version. */
  replace(sections: Section[], version: number) {
    clearTimeout(this.#timer);
    this.#version = version;
    this.#savedEdits = this.#edits;
    this.#set({ sections, status: 'saved', error: null });
  }

  #set(change: Partial<DraftState>) {
    this.#state = { ...this.#state, ...change };
    this.#listeners.forEach((listener) => listener());
  }

  #schedule(delay: number) {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => {
      this.#saveAll().catch(() => {}); // The failure is already in the state, for the editor to show.
    }, delay);
  }

  #saveAll(): Promise<void> {
    this.#running ??= this.#saveUntilCurrent().finally(() => {
      this.#running = null;
    });
    return this.#running;
  }

  async #saveUntilCurrent() {
    while (this.hasUnsavedText) {
      const saving = this.#edits;
      this.#set({ status: 'saving', error: null });
      try {
        const { version } = await this.#save({ version: this.#version, sections: this.#state.sections });
        this.#version = version;
        this.#savedEdits = saving;
      } catch (error) {
        const known = error instanceof ApiError ? error : null;
        this.#set({
          status: known?.code === 'stale_version' ? 'conflict' : 'failed',
          error: known?.message ?? 'The solution could not be saved.',
        });
        if (known && (known.status === 0 || known.status >= 500)) this.#schedule(this.#retryDelay);
        throw error;
      }
    }
    this.#set({ status: 'saved', error: null });
  }
}
