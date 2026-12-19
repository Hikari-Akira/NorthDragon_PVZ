import fs from 'node:fs';
import path from 'node:path';
import type { SaveLoadResult, SaveWriteResult } from '../src/shared/ipc';
import {
  SaveDataSchema,
  createDefaultSaveData,
  type SaveData
} from '../src/shared/saveSchema';

const SAVE_FILE_NAME = 'save.json';
const BACKUP_FILE_NAME = 'save.json.bak';
const TEMP_FILE_NAME = 'save.json.tmp';

function tryReadValidSave(filePath: string): SaveData | null {
  if (!fs.existsSync(filePath)) {
    return null;
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    const parsed: unknown = JSON.parse(raw);
    const result = SaveDataSchema.safeParse(parsed);
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

export function loadSaveFromDir(saveDir: string): SaveLoadResult {
  const mainPath = path.join(saveDir, SAVE_FILE_NAME);
  const backupPath = path.join(saveDir, BACKUP_FILE_NAME);

  const mainExists = fs.existsSync(mainPath);
  const mainData = tryReadValidSave(mainPath);
  if (mainData) {
    return { data: mainData, status: 'ok', saveDir };
  }

  const backupData = tryReadValidSave(backupPath);
  if (backupData) {
    return { data: backupData, status: 'recovered_from_backup', saveDir };
  }

  if (mainExists || fs.existsSync(backupPath)) {
    // Do NOT overwrite broken files automatically on read so user data is never lost silently.
    return {
      data: createDefaultSaveData(),
      status: 'corrupted_fallback',
      saveDir
    };
  }

  return {
    data: createDefaultSaveData(),
    status: 'fresh',
    saveDir
  };
}

export function writeSaveToDir(saveDir: string, input: SaveData): SaveWriteResult {
  const validated = SaveDataSchema.safeParse({
    ...input,
    updatedAt: new Date().toISOString()
  });

  if (!validated.success) {
    return {
      ok: false,
      saveDir,
      error: validated.error.message
    };
  }

  try {
    fs.mkdirSync(saveDir, { recursive: true });
    const mainPath = path.join(saveDir, SAVE_FILE_NAME);
    const backupPath = path.join(saveDir, BACKUP_FILE_NAME);
    const tempPath = path.join(saveDir, TEMP_FILE_NAME);

    // Only refresh backup when the current main save is valid, preserving good progress.
    const existingValid = tryReadValidSave(mainPath);
    if (!existingValid && loadSaveFromDir(saveDir).status === 'corrupted_fallback') {
      // The settings and debug buttons also share this writer. Never replace an
      // unreadable save (including a newer version) with fallback defaults.
      return { ok: false, saveDir, error: '存档无法读取，已保留原文件。' };
    }
    if (existingValid) {
      fs.copyFileSync(mainPath, backupPath);
    }

    const json = JSON.stringify(validated.data, null, 2);
    fs.writeFileSync(tempPath, json, 'utf-8');
    fs.renameSync(tempPath, mainPath);

    return { ok: true, saveDir };
  } catch (err) {
    return {
      ok: false,
      saveDir,
      error: err instanceof Error ? err.message : String(err)
    };
  }
}
