import {
  EquipmentConfigSchema,
  LevelConfigSchema,
  OcConfigSchema,
  type ClonePrototypeConfig,
  type DefenderFormConfig,
  type EquipmentConfig,
  type LevelConfig,
  type OcConfig
} from './schemas';

export const REGISTERED_HOOK_IDS = new Set<string>([]);

export interface DefenderCardEntry {
  cardId: string;
  oc: OcConfig;
  form: DefenderFormConfig;
}

export interface ClonePrototypeEntry {
  oc: OcConfig;
  prototype: ClonePrototypeConfig;
}

export interface ContentBundle {
  ocs: OcConfig[];
  ocById: Map<string, OcConfig>;
  defenderCards: DefenderCardEntry[];
  defenderCardById: Map<string, DefenderCardEntry>;
  clonePrototypeById: Map<string, ClonePrototypeEntry>;
  equipmentById: Map<string, EquipmentConfig>;
  levels: LevelConfig[];
  levelById: Map<string, LevelConfig>;
}

export interface RawContentInput {
  ocs: Array<{ source: string; data: unknown }>;
  equipment: Array<{ source: string; data: unknown }>;
  levels: Array<{ source: string; data: unknown }>;
  registeredHookIds?: ReadonlySet<string>;
}

export function validateAndBuildContent(input: RawContentInput): ContentBundle {
  const hookIds = input.registeredHookIds ?? REGISTERED_HOOK_IDS;
  const errors: string[] = [];

  const ocs: OcConfig[] = [];
  const ocById = new Map<string, OcConfig>();
  const defenderCards: DefenderCardEntry[] = [];
  const defenderCardById = new Map<string, DefenderCardEntry>();
  const clonePrototypeById = new Map<string, ClonePrototypeEntry>();
  const equipmentById = new Map<string, EquipmentConfig>();
  const levels: LevelConfig[] = [];
  const levelById = new Map<string, LevelConfig>();

  for (const item of input.ocs) {
    const parsed = OcConfigSchema.safeParse(item.data);
    if (!parsed.success) {
      errors.push(`[OC ${item.source}] ${parsed.error.message}`);
      continue;
    }
    const oc = parsed.data;
    if (ocById.has(oc.id)) {
      errors.push(`[OC ${item.source}] 重复的 OC ID: "${oc.id}"`);
      continue;
    }
    ocById.set(oc.id, oc);
    ocs.push(oc);

    for (const form of oc.defenderForms) {
      const cardId = `${oc.id}:${form.formId}`;
      if (defenderCardById.has(cardId)) {
        errors.push(`[OC ${item.source}] 重复的守方形态 ID: "${cardId}"`);
        continue;
      }
      if (form.customHookId && !hookIds.has(form.customHookId)) {
        errors.push(
          `[OC ${item.source}] 引用了未注册的 customHookId: "${form.customHookId}"`
        );
      }
      const entry: DefenderCardEntry = { cardId, oc, form };
      defenderCardById.set(cardId, entry);
      defenderCards.push(entry);
    }

    if (oc.clonePrototype) {
      const protoId = oc.clonePrototype.prototypeId;
      if (clonePrototypeById.has(protoId)) {
        errors.push(`[OC ${item.source}] 重复的复制体原型 ID: "${protoId}"`);
      } else {
        clonePrototypeById.set(protoId, { oc, prototype: oc.clonePrototype });
      }
    }
  }

  for (const item of input.equipment) {
    const parsed = EquipmentConfigSchema.safeParse(item.data);
    if (!parsed.success) {
      errors.push(`[Equipment ${item.source}] ${parsed.error.message}`);
      continue;
    }
    const eq = parsed.data;
    if (equipmentById.has(eq.id)) {
      errors.push(`[Equipment ${item.source}] 重复的装备 ID: "${eq.id}"`);
      continue;
    }
    equipmentById.set(eq.id, eq);
  }

  for (const item of input.levels) {
    const parsed = LevelConfigSchema.safeParse(item.data);
    if (!parsed.success) {
      errors.push(`[Level ${item.source}] ${parsed.error.message}`);
      continue;
    }
    const lvl = parsed.data;
    if (levelById.has(lvl.id)) {
      errors.push(`[Level ${item.source}] 重复的关卡 ID: "${lvl.id}"`);
      continue;
    }

    if (lvl.activeLanes && (new Set(lvl.activeLanes).size !== lvl.activeLanes.length ||
        lvl.activeLanes.some(row => row >= lvl.rows))) {
      errors.push(`[Level ${item.source}] 开放行重复或超出范围`);
    }
    if (lvl.cards && new Set(lvl.cards).size !== lvl.cards.length) {
      errors.push(`[Level ${item.source}] 出战卡重复`);
    }
    for (const id of lvl.cards ?? []) {
      if (!defenderCardById.has(id)) errors.push(`[Level ${item.source}] 未知出战卡 "${id}"`);
    }
    for (const wave of lvl.waves) {
      if (lvl.activeLanes && !lvl.activeLanes.includes(wave.lane)) {
        errors.push(`[Level ${item.source}] 波次位于未开放行 ${wave.lane}`);
      }
      if (wave.lane >= lvl.rows) {
        errors.push(
          `[Level ${item.source}] 波次 lane=${wave.lane} 超出关卡行数 rows=${lvl.rows}`
        );
      }
      if (!clonePrototypeById.has(wave.prototypeId)) {
        errors.push(
          `[Level ${item.source}] 引用了不存在的复制体原型 "${wave.prototypeId}"`
        );
      }
      if (wave.equipmentId && !equipmentById.has(wave.equipmentId)) {
        errors.push(
          `[Level ${item.source}] 引用了不存在的装备 "${wave.equipmentId}"`
        );
      }
    }

    levelById.set(lvl.id, lvl);
    levels.push(lvl);
  }

  if (errors.length > 0) {
    throw new Error(`配置校验失败:\n- ${errors.join('\n- ')}`);
  }

  return {
    ocs,
    ocById,
    defenderCards,
    defenderCardById,
    clonePrototypeById,
    equipmentById,
    levels,
    levelById
  };
}

export function loadBundledContent(): ContentBundle {
  const ocModules = import.meta.glob('../../data/ocs/*.json', {
    eager: true,
    import: 'default'
  });
  const eqModules = import.meta.glob('../../data/equipment/*.json', {
    eager: true,
    import: 'default'
  });
  const levelModules = import.meta.glob('../../data/levels/*.json', {
    eager: true,
    import: 'default'
  });

  const toList = (record: Record<string, unknown>) =>
    Object.entries(record)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([source, data]) => ({ source, data }));

  return validateAndBuildContent({
    ocs: toList(ocModules),
    equipment: toList(eqModules),
    levels: toList(levelModules)
  });
}
