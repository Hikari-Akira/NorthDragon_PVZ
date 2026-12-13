import { z } from 'zod';

export const CURRENT_SAVE_VERSION = 1;

export const SaveSettingsSchema = z.object({
  muted: z.boolean().default(false),
  defaultSpeed: z.union([z.literal(1), z.literal(2)]).default(1)
});

export const SaveDataSchema = z.object({
  version: z.literal(CURRENT_SAVE_VERSION),
  clearedLevels: z.array(z.string().min(1)).default([]),
  settings: SaveSettingsSchema.default({ muted: false, defaultSpeed: 1 }),
  updatedAt: z.string().default(() => new Date().toISOString())
});

export type SaveSettings = z.infer<typeof SaveSettingsSchema>;
export type SaveData = z.infer<typeof SaveDataSchema>;

export function createDefaultSaveData(): SaveData {
  return {
    version: CURRENT_SAVE_VERSION,
    clearedLevels: [],
    settings: {
      muted: false,
      defaultSpeed: 1
    },
    updatedAt: new Date().toISOString()
  };
}
