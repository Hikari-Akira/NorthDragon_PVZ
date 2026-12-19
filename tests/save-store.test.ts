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

  it('refuses writes from any source when both main and backup are unreadable', () => {
    const dir = makeTempDir();
    const brokenContent = 'NOT_VALID_JSON';
    fs.writeFileSync(path.join(dir, 'save.json'), brokenContent, 'utf-8');
    const futureVersion = '{"version":2,"clearedLevels":["future"]}';
    fs.writeFileSync(path.join(dir, 'save.json.bak'), futureVersion, 'utf-8');

    const result = loadSaveFromDir(dir);
    expect(result.status).toBe('corrupted_fallback');
    result.data.settings.defaultSpeed = 2;
    expect(writeSaveToDir(dir, result.data).ok).toBe(false);
    expect(fs.readFileSync(path.join(dir, 'save.json.bak'), 'utf-8')).toBe(futureVersion);
    expect(fs.existsSync(path.join(dir, 'save.json.tmp'))).toBe(false);
    expect(fs.readFileSync(path.join(dir, 'save.json'), 'utf-8')).toBe(
      brokenContent
    );
  });

  it('allows saving recovered progress without rotating a corrupt main into the backup', () => {
    const dir = makeTempDir();
    fs.writeFileSync(path.join(dir, 'save.json'), '{invalid');
    const data = { ...createDefaultSaveData(), clearedLevels: ['old'] };
    fs.writeFileSync(path.join(dir, 'save.json.bak'), JSON.stringify(data));
    const recovered = loadSaveFromDir(dir);
    recovered.data.clearedLevels.push('new');
    expect(writeSaveToDir(dir, recovered.data).ok).toBe(true);
    expect(loadSaveFromDir(dir).data.clearedLevels).toEqual(['old', 'new']);
    expect(fs.readFileSync(path.join(dir, 'save.json.bak'), 'utf-8')).toBe(JSON.stringify(data));
  });
});
