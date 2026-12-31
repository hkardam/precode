import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';
import { call, isMac, listen } from '../lib/desktop.ts';
import { attempt } from '../lib/dialogs.tsx';
import { arrange, layout } from '../lib/layout.ts';
import { Store } from '../lib/store.ts';

export interface OpenTerminal {
  id: number;
  screen: Terminal;
  fit: FitAddon;
}

interface Terminals {
  list: readonly OpenTerminal[];
  active: number | null;
}

export const terminals = new Store<Terminals>({ list: [], active: null });

/** Output can arrive just before the answer that names its terminal. */
const early = new Map<number, string>();

const find = (id: number) => terminals.get().list.find((terminal) => terminal.id === id);

/** Problems with a terminal that just closed are nobody's concern. */
const tell = (request: Promise<unknown>) => void request.catch(() => {});

function show(terminal: OpenTerminal, data: string) {
  terminal.screen.write(data, () => tell(call('terminal:shown', terminal.id, data.length)));
}

listen({
  'terminal:data': (id, data) => {
    const terminal = find(id);
    if (terminal) show(terminal, data);
    else if (isOpening) early.set(id, (early.get(id) ?? '') + data);
  },
  'terminal:exit': remove,
});

function theme() {
  const style = getComputedStyle(document.documentElement);
  const colour = (name: string) => style.getPropertyValue(`--${name}`).trim();
  const isDark = layout.get().theme === 'dark';
  return {
    background: colour('surface-000'),
    foreground: colour('ink'),
    cursor: colour('brand'),
    cursorAccent: colour('surface-000'),
    selectionBackground: colour('surface-300'),
    black: isDark ? colour('surface-300') : colour('ink'),
    red: colour('rejected'),
    green: colour('approved'),
    yellow: colour('pending'),
    blue: colour('review'),
    magenta: colour('brand'),
    cyan: isDark ? '#7fd3d8' : '#1f7d86',
    white: isDark ? colour('ink') : colour('ink-muted'),
    brightBlack: colour('ink-muted'),
    brightRed: colour('rejected'),
    brightGreen: colour('approved'),
    brightYellow: colour('pending'),
    brightBlue: colour('review'),
    brightMagenta: colour('brand-hover'),
    brightCyan: isDark ? '#a5e4e8' : '#17646b',
    brightWhite: colour('ink'),
  };
}

let shownTheme = layout.get().theme;
layout.subscribe(() => {
  if (shownTheme === layout.get().theme) return;
  shownTheme = layout.get().theme;
  // The colours are only there once the page has the new theme.
  queueMicrotask(() => terminals.get().list.forEach(({ screen }) => (screen.options.theme = theme())));
});

const font = '"JetBrains Mono Variable", ui-monospace, Menlo, Consolas, monospace';

let isOpening = false;

export async function openTerminal() {
  if (isOpening) return;
  isOpening = true;
  await attempt('The terminal can’t start', async () => {
    // The size of a character is measured once, so the font has to be there.
    await document.fonts.load(`13px ${font}`).catch(() => {});
    const id = await call('terminal:open', { cols: 80, rows: 24 });
    const screen = new Terminal({ fontFamily: font, fontSize: 13, lineHeight: 1.2, scrollback: 5000, theme: theme() });
    const fit = new FitAddon();
    screen.loadAddon(fit);
    screen.onData((data) => tell(call('terminal:write', id, data)));
    screen.onResize((size) => tell(call('terminal:resize', id, size)));
    screen.attachCustomKeyEventHandler((event) => !isAppKey(event, screen));
    const terminal = { id, screen, fit };
    terminals.set({ list: [...terminals.get().list, terminal], active: id });
    const output = early.get(id);
    if (output) show(terminal, output);
  });
  early.clear();
  isOpening = false;
}

/** Keys that the terminal leaves to the app. */
function isAppKey(event: KeyboardEvent, screen: Terminal): boolean {
  if (event.ctrlKey && event.code === 'Backquote') return true;
  if (isMac || !event.ctrlKey || !event.shiftKey) return false;
  if (event.code === 'KeyC') {
    event.preventDefault();
    if (event.type === 'keydown' && screen.hasSelection()) tell(navigator.clipboard.writeText(screen.getSelection()));
    return true;
  }
  return event.code === 'KeyV'; // The page pastes by itself.
}

export const activateTerminal = (id: number) => terminals.set({ ...terminals.get(), active: id });

function remove(id: number) {
  const terminal = find(id);
  if (!terminal) return;
  const list = terminals.get().list.filter((other) => other !== terminal);
  const { active } = terminals.get();
  terminals.set({ list, active: active === id ? (list.at(-1)?.id ?? null) : active });
  terminal.screen.dispose();
  if (list.length === 0) arrange({ isTerminalOpen: false });
}

export function closeTerminal(id: number) {
  tell(call('terminal:close', id));
  remove(id);
}

/** The main process has ended the shells already, because another folder was opened. */
export function forgetTerminals() {
  for (const { screen } of terminals.get().list) screen.dispose();
  terminals.set({ list: [], active: null });
}
