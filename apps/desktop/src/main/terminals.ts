import { spawn, type IPty } from 'node-pty';

interface Size {
  cols: number;
  rows: number;
}

interface Listeners {
  onData: (id: number, data: string) => void;
  onExit: (id: number) => void;
}

/** Characters that may be on their way to the window before the program has to wait. */
const highWater = 400_000;
const lowWater = 100_000;

const shell = () => (process.platform === 'win32' ? 'powershell.exe' : process.env.SHELL || '/bin/sh');

/** The shells of the window. */
export class Terminals {
  private readonly open = new Map<number, { pty: IPty; waiting: number; isPaused: boolean }>();
  private nextId = 1;

  constructor(private readonly listeners: Listeners) {}

  start(cwd: string, { cols, rows }: Size): number {
    const id = this.nextId++;
    // On a Mac, apps don't get the PATH of the shell's profile unless the shell is a login shell.
    const pty = spawn(shell(), process.platform === 'darwin' ? ['-l'] : [], {
      name: 'xterm-256color',
      cols,
      rows,
      cwd,
      env: { ...process.env, COLORTERM: 'truecolor', TERM_PROGRAM: 'Cadence' },
    });
    const terminal = { pty, waiting: 0, isPaused: false };
    this.open.set(id, terminal);
    pty.onData((data) => {
      if (!this.open.has(id)) return;
      terminal.waiting += data.length;
      if (!terminal.isPaused && terminal.waiting > highWater) {
        terminal.isPaused = true;
        pty.pause();
      }
      this.listeners.onData(id, data);
    });
    pty.onExit(() => {
      if (this.open.delete(id)) this.listeners.onExit(id);
    });
    return id;
  }

  write(id: number, data: string) {
    this.open.get(id)?.pty.write(data);
  }

  resize(id: number, { cols, rows }: Size) {
    if (cols > 0 && rows > 0) this.open.get(id)?.pty.resize(cols, rows);
  }

  shown(id: number, length: number) {
    const terminal = this.open.get(id);
    if (!terminal) return;
    terminal.waiting -= length;
    if (terminal.isPaused && terminal.waiting < lowWater) {
      terminal.isPaused = false;
      terminal.pty.resume();
    }
  }

  close(id: number) {
    const terminal = this.open.get(id);
    this.open.delete(id);
    terminal?.pty.kill();
  }

  closeAll() {
    for (const id of [...this.open.keys()]) this.close(id);
  }
}
