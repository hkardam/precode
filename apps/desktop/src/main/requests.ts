import * as git from '@cadence/workspace';
import { dialog, Menu, shell, type BrowserWindow } from 'electron';
import type { Requests } from '../shared/api.ts';
import * as files from './files.ts';
import { lastFolder, rememberFolder } from './settings.ts';
import type { Terminals } from './terminals.ts';

/** The answer to everything the window asks. */
export function createRequests(window: BrowserWindow, terminals: Terminals): Requests {
  let folder = lastFolder();

  function root(): string {
    if (!folder) throw new Error('Open a folder first.');
    return folder;
  }

  async function repository(): Promise<string> {
    const top = await git.repositoryRoot(root());
    if (!top) throw new Error('This folder is not in a git repository.');
    return top;
  }

  return {
    'folder:current': async () => folder,
    'folder:choose': async () => {
      const { filePaths } = await dialog.showOpenDialog(window, {
        properties: ['openDirectory', 'createDirectory'],
        ...(folder && { defaultPath: folder }),
      });
      const chosen = filePaths[0];
      if (!chosen) return null;
      if (chosen !== folder) terminals.closeAll();
      folder = chosen;
      rememberFolder(chosen);
      return chosen;
    },

    'files:list': (path) => files.listFolder(root(), path),
    'files:read': (path) => files.readTextFile(root(), path),
    'files:version': (path) => files.fileVersion(root(), path),
    'files:save': (path, text, version) => files.saveTextFile(root(), path, text, version),
    'files:create': (path, kind) => files.createItem(root(), path, kind),
    'files:rename': (from, to) => files.renameItem(root(), from, to),
    'files:trash': (path) => shell.trashItem(files.resolveItem(root(), path)),
    'files:show': async (path) => shell.showItemInFolder(files.resolveInside(root(), path)),

    'git:status': async () => ((await git.repositoryRoot(root())) ? git.workingTree(root()) : null),
    'git:init': () => git.createRepository(root()),
    'git:stage': async (paths) => git.stage(await repository(), paths),
    'git:unstage': async (paths) => git.unstage(await repository(), paths),
    'git:discard': async ({ known, unknown }) => {
      const top = await repository();
      await git.discard(top, known);
      for (const path of unknown) await shell.trashItem(files.resolveItem(top, path));
    },
    'git:compare': async (file) => {
      const top = await repository();
      files.resolveItem(top, file.path);
      return git.compareFile(top, file);
    },
    'git:commit': async (message) => git.commit(await repository(), message),
    'git:branches': async () => git.listBranches(await repository()),
    'git:switch': async (name, options) => git.switchBranch(await repository(), name, options),
    'git:fetch': async () => git.fetchRemote(await repository()),
    'git:pull': async () => git.pull(await repository()),
    'git:push': async () => git.push(await repository()),

    'terminal:open': async (size) => terminals.start(root(), size),
    'terminal:write': async (id, data) => terminals.write(id, data),
    'terminal:resize': async (id, size) => terminals.resize(id, size),
    'terminal:shown': async (id, length) => terminals.shown(id, length),
    'terminal:close': async (id) => terminals.close(id),

    'menu:show': (choices) =>
      new Promise((resolve) => {
        const menu = Menu.buildFromTemplate(
          choices.map(({ id, label }) => ({ label, click: () => resolve(id) })),
        );
        // A click is reported just after the menu closes.
        menu.popup({ window, callback: () => setTimeout(() => resolve(null), 100) });
      }),
  };
}
