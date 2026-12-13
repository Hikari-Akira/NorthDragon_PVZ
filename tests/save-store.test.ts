import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadSaveFromDir, writeSaveToDir } from '../electron/saveStore';
import { createDefaultSaveData } from '@/shared/saveSchema';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nd-save-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('electron saveStore safety', () => {
  it('returns fresh save when directory does not exist', () => {
    const dir = path.join(makeTempDir(), 'nested-save');
    const result = loadSaveFromDir(dir);
    expect(result.status).toBe('fresh');
    expect(result.data.version).toBe(1);
    expect(result.data.clearedLevels).toEqual([]);
  });

  it('writes backup and recovers from backup if main save is corrupted', () => {
    const dir = makeTempDir();
    const initial = {
      ...createDefaultSaveData(),
      clearedLevels: ['level_01_test']
    };
    expect(writeSaveToDir(dir, initial).ok).toBe(true);

    // Second valid write creates save.json.bak from the first valid save
    const second = {
      ...initial,
      clearedLevels: ['level_01_test', 'level_02']
    };
    expect(writeSaveToDir(dir, second).ok).toBe(true);
    expect(fs.existsSync(path.join(dir, 'save.json.bak'))).toBe(true);

    // Corrupt main save.json
    fs.writeFileSync(path.join(dir, 'save.json'), '{broken json!!!', 'utf-8');

    const recovered = loadSaveFromDir(dir);
    expect(recovered.status).toBe('recovered_from_backup');
    expect(recovered.data.clearedLevels).toEqual(['level_01_test']);
  });

  it('does not overwrite corrupted files when both main and backup fail', () => {
    const dir = makeTempDir();
    const brokenContent = 'NOT_VALID_JSON';
    fs.writeFileSync(path.join(dir, 'save.json'), brokenContent, 'utf-8');

    const result = loadSaveFromDir(dir);
    expect(result.status).toBe('corrupted_fallback');
    expect(fs.readFileSync(path.join(dir, 'save.json'), 'utf-8')).toBe(
      brokenContent
    );
  });
});
