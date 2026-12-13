import type { SaveData } from './saveSchema';

export type SaveLoadStatus =
  | 'fresh'
  | 'ok'
  | 'recovered_from_backup'
  | 'corrupted_fallback';

export interface SaveLoadResult {
  data: SaveData;
  status: SaveLoadStatus;
  saveDir: string;
}

export interface SaveWriteResult {
  ok: boolean;
  saveDir: string;
  error?: string;
}

export interface AppRuntimeInfo {
  isPackaged: boolean;
  saveDir: string;
  appVersion: string;
}

export interface DesktopBridge {
  getRuntimeInfo: () => Promise<AppRuntimeInfo>;
  loadSave: () => Promise<SaveLoadResult>;
  writeSave: (data: SaveData) => Promise<SaveWriteResult>;
}

declare global {
  interface Window {
    desktopBridge?: DesktopBridge;
  }
}
