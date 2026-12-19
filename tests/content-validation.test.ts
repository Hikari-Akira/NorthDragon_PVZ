import { describe, expect, it } from 'vitest';
import {
  loadBundledContent,
  validateAndBuildContent
} from '@/content/registry';
import { DefenderFormSchema } from '@/content/schemas';

describe('content bundle & Zod validation', () => {
  it.each([
    ['shooter', { damage: 10, attackIntervalSec: 1 }],
    ['shooter', { damage: 10, attackIntervalSec: 1, projectileSpeed: -10 }],
    ['producer', { produceAmount: 25, produceIntervalSec: 0 }],
    ['producer', { produceAmount: 25, produceIntervalSec: 1, script: 'invalid' }],
    ['blocker', { damage: 10 }]
  ])('rejects invalid %s parameters %o', (archetype, params) => {
    expect(DefenderFormSchema.safeParse({
      formId: 'base', formName: 'test', archetype, cost: 0, cooldownSec: 0, maxHp: 1, params
    }).success).toBe(false);
  });

  it('loads and validates all bundled data/ JSON configs cleanly', () => {
    const bundle = loadBundledContent();
    expect(bundle.ocs.length).toBeGreaterThanOrEqual(2);
    expect(bundle.defenderCards.length).toBeGreaterThanOrEqual(2);
    expect(bundle.levels.length).toBeGreaterThanOrEqual(1);
    expect(bundle.ocById.has('demo_with_art')).toBe(true);
    expect(bundle.ocById.has('demo_missing_art')).toBe(true);
    expect(bundle.ocById.has('amber_sprout')).toBe(true);
    expect(bundle.ocById.has('clone_only_scout')).toBe(true);
    expect(bundle.clonePrototypeById.has('clone_scout_raider')).toBe(true);
    expect(bundle.equipmentById.get('demo_helm')?.icon).toBe(
      './assets/equipment/demo_helm.png'
    );
  });

  it('rejects duplicate OC IDs', () => {
    const sample = {
      id: 'dup_oc',
      name: '测试 OC',
      description: 'desc',
      artwork: './assets/ocs/a.png',
      themeColor: '#123456',
      defenderForms: []
    };

    expect(() =>
      validateAndBuildContent({
        ocs: [
          { source: 'a.json', data: sample },
          { source: 'b.json', data: sample }
        ],
        equipment: [],
        levels: []
      })
    ).toThrow(/重复的 OC ID/);
  });

  it('rejects unregistered customHookId', () => {
    expect(() =>
      validateAndBuildContent({
        ocs: [
          {
            source: 'bad_hook.json',
            data: {
              id: 'bad_hook_oc',
              name: '测试 OC',
              description: 'desc',
              artwork: './assets/ocs/a.png',
              themeColor: '#123456',
              defenderForms: [
                {
                  formId: 'base',
                  formName: '基础',
                  archetype: 'shooter',
                  cost: 100,
                  cooldownSec: 5,
                  maxHp: 100,
                  params: { damage: 10, attackIntervalSec: 1, projectileSpeed: 300 },
                  customHookId: 'not_registered'
                }
              ]
            }
          }
        ],
        equipment: [],
        levels: []
      })
    ).toThrow(/未注册的 customHookId/);
  });

  it('rejects broken level wave references', () => {
    expect(() =>
      validateAndBuildContent({
        ocs: [],
        equipment: [],
        levels: [
          {
            source: 'bad_level.json',
            data: {
              id: 'lvl_bad',
              name: '坏关卡',
              rows: 5,
              cols: 9,
              startingResource: 100,
              ambientGainPerSec: 1,
              waves: [
                {
                  timeSec: 1,
                  lane: 0,
                  prototypeId: 'missing_proto',
                  equipmentId: 'missing_eq'
                }
              ]
            }
          }
        ]
      })
    ).toThrow(/不存在的复制体原型/);
  });
});
