import { contextBridge, ipcRenderer } from 'electron';
import type { DesktopBridge } from '../src/shared/ipc';
import type { SaveData } from '../src/shared/saveSchema';

const bridge: DesktopBridge = {
  getRuntimeInfo: () => ipcRenderer.invoke('app:get-runtime-info'),
  loadSave: () => ipcRenderer.invoke('save:load'),
  writeSave: (data: SaveData) => ipcRenderer.invoke('save:write', data)
};

contextBridge.exposeInMainWorld('desktopBridge', bridge);
