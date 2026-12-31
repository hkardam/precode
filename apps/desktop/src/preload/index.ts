import { contextBridge, ipcRenderer } from 'electron';
import type { Bridge } from '../shared/api.ts';

const bridge: Bridge = {
  platform: process.platform,
  call: (name, args) => ipcRenderer.invoke('call', name, args),
  on: (listener) => void ipcRenderer.on('event', (_event, name: string, args: unknown[]) => listener(name, args)),
};

contextBridge.exposeInMainWorld('cadence', bridge);
