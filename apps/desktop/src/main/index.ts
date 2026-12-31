import { join } from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, session } from 'electron';
import type { Events, Requests, Result } from '../shared/api.ts';
import { createRequests } from './requests.ts';
import { Terminals } from './terminals.ts';

let window: BrowserWindow | null = null;

function openWindow() {
  const created = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 640,
    minHeight: 420,
    title: 'Cadence',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#241d2b' : '#fff5fa',
    webPreferences: { preload: join(import.meta.dirname, '../preload/index.cjs'), sandbox: true, contextIsolation: true },
  });
  window = created;
  const page = created.webContents;

  const send = <Name extends keyof Events>(name: Name, ...args: Events[Name]) => {
    if (!page.isDestroyed()) page.send('event', name, args);
  };
  const terminals = new Terminals({
    onData: (id, data) => send('terminal:data', id, data),
    onExit: (id) => send('terminal:exit', id),
  });
  const requests = createRequests(created, terminals);

  ipcMain.removeHandler('call');
  ipcMain.handle('call', async (event, name: string, args: unknown[]): Promise<Result> => {
    if (event.senderFrame !== page.mainFrame || !Object.hasOwn(requests, name)) return { error: 'Not allowed.' };
    try {
      return { value: await (requests[name as keyof Requests] as (...args: unknown[]) => Promise<unknown>)(...args) };
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) };
    }
  });

  // The window only ever shows the app itself.
  page.on('will-navigate', (event) => {
    if (event.url !== page.getURL()) event.preventDefault();
  });
  page.setWindowOpenHandler(() => ({ action: 'deny' }));

  // A page that loads again knows nothing of the shells it had.
  page.on('did-navigate', () => terminals.closeAll());
  page.on('will-prevent-unload', (event) => {
    const answer = dialog.showMessageBoxSync(created, {
      type: 'warning',
      message: 'Close without saving?',
      detail: 'Some files have changes that are not saved. They will be lost.',
      buttons: ['Keep open', 'Close without saving'],
      defaultId: 0,
      cancelId: 0,
    });
    if (answer === 1) event.preventDefault(); // Prevents the page from staying.
  });
  if (!app.isPackaged) {
    page.on('before-input-event', (_event, input) => {
      if (input.type === 'keyDown' && input.key === 'F12') page.toggleDevTools();
    });
  }
  created.on('closed', () => {
    terminals.closeAll();
    window = null;
  });

  const devServer = process.env.ELECTRON_RENDERER_URL;
  if (!app.isPackaged && devServer) void created.loadURL(devServer);
  else void created.loadFile(join(import.meta.dirname, '../renderer/index.html'));
}

function start() {
  // A Mac needs a menu for copy and paste. Elsewhere its shortcuts would take keys away from the terminal.
  Menu.setApplicationMenu(
    process.platform === 'darwin'
      ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }])
      : null,
  );
  session.defaultSession.setPermissionRequestHandler((_page, permission, answer) =>
    answer(permission === 'clipboard-sanitized-write'),
  );
  openWindow();
  app.on('activate', () => {
    if (!window) openWindow();
  });
}

if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
  void app.whenReady().then(start);
} else {
  app.quit();
}
