import { z } from 'zod';

const StableIdSchema = z
  .string()
  .min(1)
  .regex(/^[a-z0-9][a-z0-9_-]*$/, 'ID 必须使用小写字母、数字、下划线或短横线');

const HexColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, '颜色必须是 6 位 Hex，例如 #3b82f6');

const RelativeAssetPathSchema = z
  .string()
  .min(1)
  .refine(
    (val) => val.startsWith('./assets/'),
    '资源路径必须以 ./assets/ 开头以兼容开发与打包路径'
  );

export const DefenderArchetypeSchema = z.enum([
  'producer',
  'shooter',
  'blocker'
]);

const formBase = z.object({
  formId: StableIdSchema,
  formName: z.string().min(1),
  cost: z.number().int().min(0),
  cooldownSec: z.number().min(0),
  maxHp: z.number().positive(),
  customHookId: StableIdSchema.optional()
});

export const DefenderFormSchema = z.discriminatedUnion('archetype', [
  formBase.extend({
    archetype: z.literal('producer'),
    params: z.strictObject({
      produceAmount: z.number().positive(),
      produceIntervalSec: z.number().positive()
    })
  }),
  formBase.extend({
    archetype: z.literal('shooter'),
    params: z.strictObject({
      damage: z.number().positive(),
      attackIntervalSec: z.number().positive(),
      projectileSpeed: z.number().positive()
    })
  }),
  formBase.extend({
    archetype: z.literal('blocker'),
    params: z.strictObject({})
  })
]);

export const ClonePrototypeSchema = z.object({
  prototypeId: StableIdSchema,
  displayName: z.string().min(1),
  baseHp: z.number().positive(),
  baseSpeed: z.number().positive(),
  attackDamage: z.number().min(0),
  attackIntervalSec: z.number().positive(),
  artwork: RelativeAssetPathSchema.optional()
});

export const OcConfigSchema = z.object({
  id: StableIdSchema,
  name: z.string().min(1),
  author: z.string().min(1).optional(),
  description: z.string().min(1),
  artwork: RelativeAssetPathSchema,
  themeColor: HexColorSchema,
  defenderForms: z.array(DefenderFormSchema),
  clonePrototype: ClonePrototypeSchema.optional()
});

export const EquipmentConfigSchema = z.object({
  id: StableIdSchema,
  name: z.string().min(1),
  armorHp: z.number().positive(),
  speedMultiplier: z.number().positive(),
  attackMultiplier: z.number().positive(),
  overlayColor: HexColorSchema,
  icon: RelativeAssetPathSchema.optional(),
  breakRewardResource: z.number().min(0).optional()
});

export const WaveSpawnSchema = z.object({
  timeSec: z.number().min(0),
  lane: z.number().int().min(0),
  prototypeId: StableIdSchema,
  equipmentId: StableIdSchema.optional()
});

export const LevelConfigSchema = z.object({
  id: StableIdSchema,
  name: z.string().min(1),
  rows: z.number().int().positive().default(5),
  cols: z.number().int().positive().default(9),
  startingResource: z.number().min(0),
  ambientGainPerSec: z.number().min(0),
  waves: z.array(WaveSpawnSchema)
});

export type DefenderFormConfig = z.infer<typeof DefenderFormSchema>;
export type ClonePrototypeConfig = z.infer<typeof ClonePrototypeSchema>;
export type OcConfig = z.infer<typeof OcConfigSchema>;
export type EquipmentConfig = z.infer<typeof EquipmentConfigSchema>;
export type LevelConfig = z.infer<typeof LevelConfigSchema>;
