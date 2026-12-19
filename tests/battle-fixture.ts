import { validateAndBuildContent } from '@/content/registry';
import type { LevelConfig } from '@/content/schemas';
import { Battle } from '@/core/battle';

export function spawn(timeSec: number, lane = 0, armored = false) {
  return { timeSec, lane, prototypeId: 'test', ...(armored ? { equipmentId: 'helm' } : {}) };
}

export function setup({
  waves = [spawn(100)],
  speed = 30, hp = 100, armor = 15, damage = 20,
  projectileSpeed = 36000, attackIntervalSec = 1, seed = 7
}: {
  waves?: LevelConfig['waves'];
  speed?: number;
  hp?: number;
  armor?: number;
  damage?: number;
  projectileSpeed?: number;
  attackIntervalSec?: number;
  seed?: number;
} = {}) {
  const base = { formName: 'test', cooldownSec: 0, maxHp: 100, cost: 0 };
  const bundle = validateAndBuildContent({
    ocs: [{ source: 'test.json', data: {
      id: 'oc', name: 'test', description: 'test', artwork: './assets/test.png',
      themeColor: '#112233',
      defenderForms: [
        { ...base, formId: 'shield', archetype: 'blocker', params: {}, cost: 21 },
        { ...base, formId: 'produce', archetype: 'producer', cost: 50, cooldownSec: 2,
          params: { produceAmount: 25, produceIntervalSec: 3 } },
        { ...base, formId: 'shoot', archetype: 'shooter',
          params: { damage, attackIntervalSec, projectileSpeed } }
      ],
      clonePrototype: {
        prototypeId: 'test', displayName: 'copy', baseHp: hp, baseSpeed: speed,
        attackDamage: 25, attackIntervalSec: 0.1
      }
    } }],
    equipment: [{ source: 'helm.json', data: {
      id: 'helm', name: 'test', armorHp: armor, speedMultiplier: 0.5, attackMultiplier: 2,
      overlayColor: '#123456', breakRewardResource: 10
    } }],
    levels: [{ source: 'level.json', data: {
      id: 'level', name: 'test', startingResource: 100, ambientGainPerSec: 1.5, waves
    } }]
  });
  return new Battle(bundle, 'level', seed);
}

export function run(battle: Battle, ticks: number) {
  for (let i = 0; i < ticks; i++) battle.step();
}

export function deploy(battle: Battle, cardId: string, row = 0, col = 0) {
  return battle.command({ type: 'deploy', cardId, row, col });
}
