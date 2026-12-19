import { describe, expect, it } from 'vitest';
import { BattleClock } from '@/app/battleClock';
import { BattleSession } from '@/app/battleSession';
import { loadBundledContent, validateAndBuildContent } from '@/content/registry';
import { Battle } from '@/core/battle';
import { BattleEffects } from '@/render/battleEffects';

const content = loadBundledContent();

describe('BattleSession integration and UX guards', () => {
  it('handles unaffordable, cooldown, double-withdraw, and pause deployment rules', () => {
    const session = new BattleSession(content, 'level_01_test');
    const initial = session.startBattle('level_01_test', 2026, 1);
    expect(initial).toMatchObject({
      tick: 0,
      status: 'running',
      resource: 150,
      defenders: [],
      spawned: 0,
      totalSpawns: 5
    });

    // Unaffordable card (200) clears previously selected 50 card and flashes feedback.
    session.selectCard('amber_sprout:base', 0);
    expect(session.selectedCardId).toBe('amber_sprout:base');
    session.selectCard('demo_missing_art:base', 100);
    expect(session.selectedCardId).toBeNull();
    expect(session.feedbackKind).toBe('insufficient');
    expect(session.feedbackCardId).toBe('demo_missing_art:base');
    expect(session.clickCell(2, 4, 150)).toBe('none');
    expect(session.currentSnapshot?.resource).toBe(150);

    // Pause tactically, deploy 50 card, verify cooldown rejects re-selection cleanly.
    session.setPaused(true, 'manual');
    expect(session.pauseReason).toBe('manual');
    session.selectCard('amber_sprout:base', 200);
    expect(session.clickCell(2, 4, 210)).toBe('ok');
    expect(session.currentSnapshot?.resource).toBe(100);
    expect(session.currentSnapshot?.defenders).toHaveLength(1);
    expect(session.currentSnapshot?.cooldownTicks['amber_sprout:base']).toBe(150);

    // Selecting a cooling-down card clears any other held card and triggers cooldown feedback.
    session.selectCard('demo_with_art:base', 220);
    expect(session.selectedCardId).toBe('demo_with_art:base');
    session.selectCard('amber_sprout:base', 230);
    expect(session.selectedCardId).toBeNull();
    expect(session.feedbackKind).toBe('cooldown');
    expect(session.feedbackCardId).toBe('amber_sprout:base');

    // Double shovel withdraw refunds 50% exactly once and keeps cooldown intact.
    session.toggleShovel();
    expect(session.clickCell(2, 4, 240)).toBe('ok');
    expect(session.currentSnapshot?.resource).toBe(125);
    expect(session.currentSnapshot?.defenders).toHaveLength(0);
    expect(session.currentSnapshot?.cooldownTicks['amber_sprout:base']).toBe(150);
    session.toggleShovel();
    expect(session.clickCell(2, 4, 250)).toBe('empty');
    expect(session.currentSnapshot?.resource).toBe(125);

    // Drain events once on frame and verify paused deploy/withdraw effects play immediately.
    session.advanceFrame(300);
    expect(session.currentSnapshot?.tick).toBe(0);
    expect(session.effects.floatingTexts.some((t) => t.text === '+25')).toBe(true);
  });

  it('auto-pauses on blur, discards pause gaps even without an intervening frame, and caps huge frame stalls', () => {
    const session = new BattleSession(content, 'level_01_test');
    session.startBattle('level_01_test', 2026, 1);
    session.advanceFrame(0);
    session.advanceFrame(100);
    expect(session.currentSnapshot?.tick).toBe(3);

    // Window blur pauses and records reason; subsequent frames stay frozen until explicit resume.
    expect(session.handleWindowBlur()).toBe(true);
    expect(session.pauseReason).toBe('blur');
    session.advanceFrame(5000);
    expect(session.currentSnapshot?.tick).toBe(3);

    // Rapid pause/resume with no frame in between discards elapsed pause time.
    session.setPaused(false, 'none');
    session.setPaused(true, 'manual');
    session.setPaused(false, 'none');
    session.advanceFrame(20000);
    expect(session.currentSnapshot?.tick).toBe(3);

    // Large wall-clock jump (e.g. OS stall or title-bar drag) is clamped to 250ms per frame.
    session.advanceFrame(30000);
    expect(session.currentSnapshot?.tick).toBeLessThanOrEqual(11);
  });

  it('caps the raw clock at 250ms and discards excess time without losing partial ticks', () => {
    const battle = new Battle(content, 'level_01_test', 2026);
    const clock = new BattleClock(battle);
    clock.frame(0, 1);
    clock.frame(10_000, 1);
    expect(battle.snapshot().tick).toBe(7);
    clock.frame(10_050, 1);
    expect(battle.snapshot().tick).toBe(9);
    clock.frame(20_050, 2);
    expect(battle.snapshot().tick).toBe(24);
  });

  it('plays armorBreak, death, and collect VFX for same-frame events after units disappear, and clears on restart', () => {
    const tinyBundle = validateAndBuildContent({
      ocs: [
        {
          source: 'fx_oc.json',
          data: {
            id: 'fx_oc',
            name: '测试龙',
            description: 'fx test',
            artwork: './assets/ocs/test_dragon.png',
            themeColor: '#3b82f6',
            defenderForms: [
              {
                formId: 'base',
                formName: '星弹',
                archetype: 'shooter',
                cost: 50,
                cooldownSec: 0,
                maxHp: 200,
                params: { damage: 50, attackIntervalSec: 1, projectileSpeed: 36000 }
              }
            ],
            clonePrototype: {
              prototypeId: 'fx_clone',
              displayName: '测试复制体',
              baseHp: 5,
              baseSpeed: 30,
              attackDamage: 10,
              attackIntervalSec: 1
            }
          }
        }
      ],
      equipment: [
        {
          source: 'fx_helm.json',
          data: {
            id: 'fx_helm',
            name: '薄盔',
            armorHp: 10,
            speedMultiplier: 1,
            attackMultiplier: 1,
            overlayColor: '#94a3b8',
            breakRewardResource: 15
          }
        }
      ],
      levels: [
        {
          source: 'fx_level.json',
          data: {
            id: 'fx_level',
            name: 'FX 测试关',
            startingResource: 100,
            ambientGainPerSec: 0,
            waves: [{ timeSec: 0, lane: 2, prototypeId: 'fx_clone', equipmentId: 'fx_helm' }]
          }
        }
      ]
    });

    const battle = new Battle(tinyBundle, 'fx_level', 1);
    const fx = new BattleEffects();
    battle.command({ type: 'deploy', cardId: 'fx_oc:base', row: 2, col: 0 });
    battle.step();
    const snap = battle.snapshot();
    const events = battle.drainEvents();
    expect(snap.clones).toHaveLength(0);
    expect(snap.status).toBe('won');
    expect(events.find(e => e.type === 'hit')).toMatchObject({
      side: 'clone', damage: 50, armorAbsorbed: 10
    });
    expect(events.find(e => e.type === 'death')).toMatchObject({
      side: 'clone', prototypeId: 'fx_clone'
    });

    fx.consumeEvents(events, tinyBundle, snap);
    expect(fx.brokenHelms).toHaveLength(1);
    expect(fx.flyingOrbs).toHaveLength(1);
    expect(fx.floatingTexts.some((t) => t.text === '破甲 +15')).toBe(true);
    expect(fx.burstPuffs.some((p) => p.kind === 'death')).toBe(true);
    expect(fx.burstPuffs.find(p => p.kind === 'death')?.color).toBe('#3b82f6');

    fx.clear();
    expect(fx.brokenHelms).toHaveLength(0);
    expect(fx.flyingOrbs).toHaveLength(0);
    expect(fx.floatingTexts).toHaveLength(0);
    expect(fx.burstPuffs).toHaveLength(0);
  });

  it('handles empty-wave levels without NaN and wins cleanly on the first frame', () => {
    const emptyBundle = validateAndBuildContent({
      ocs: content.ocs.map((data, idx) => ({ source: `oc_${idx}.json`, data })),
      equipment: [...content.equipmentById.values()].map((data, idx) => ({
        source: `eq_${idx}.json`,
        data
      })),
      levels: [
        {
          source: 'empty.json',
          data: {
            id: 'empty_level',
            name: '空波次测试',
            startingResource: 150,
            ambientGainPerSec: 1.5,
            waves: []
          }
        }
      ]
    });

    const session = new BattleSession(emptyBundle, 'empty_level');
    const snap = session.startBattle('empty_level', 2026, 1);
    expect(snap.status).toBe('won');
    expect(snap.totalSpawns).toBe(0);
    const frame = session.advanceFrame(0);
    expect(frame.justFinished).toBe('won');
    expect(session.advanceFrame(16).justFinished).toBeNull();
  });

  it('also wins level_01_test with an independent two-producer lineup preserving all 5 guards', () => {
    const session = new BattleSession(content, 'level_01_test');
    session.startBattle('level_01_test', 2026, 2);
    session.advanceFrame(0);

    const queue: Array<{ cardId: string; row: number; col: number }> = [
      { cardId: 'amber_sprout:base', row: 0, col: 0 },
      { cardId: 'amber_sprout:base', row: 4, col: 0 },
      { cardId: 'demo_with_art:base', row: 1, col: 0 },
      { cardId: 'demo_with_art:base', row: 3, col: 0 },
      { cardId: 'demo_with_art:base', row: 2, col: 0 },
      { cardId: 'demo_missing_art:base', row: 2, col: 1 }
    ];

    let nowMs = 0;
    let finished: 'won' | 'lost' | null = null;
    let deployedBlocker = false;
    while (nowMs < 120_000 && !finished) {
      const next = queue[0];
      if (next) {
        session.selectCard(next.cardId, nowMs);
        if (session.selectedCardId === next.cardId) {
          const res = session.clickCell(next.row, next.col, nowMs);
          if (res === 'ok') {
            if (next.cardId === 'demo_missing_art:base') deployedBlocker = true;
            queue.shift();
          }
        }
      }
      nowMs += 50;
      const res = session.advanceFrame(nowMs);
      if (res.justFinished) finished = res.justFinished;
      for (const drop of res.snapshot?.drops ?? []) {
        session.collectAt(drop.x, drop.y);
      }
    }

    expect(finished).toBe('won');
    expect(deployedBlocker).toBe(true);
    expect(session.currentSnapshot?.spawned).toBe(5);
    expect(session.currentSnapshot?.guardAvailable.filter(Boolean).length).toBeGreaterThanOrEqual(4);
  });

  it('reproduces both defeat (empty field) and the official winning lineup via BattleSession', () => {
    const emptyRun = new BattleSession(content, 'level_01_test');
    emptyRun.startBattle('level_01_test', 2026, 2);
    let now = 0;
    let emptyOutcome: 'won' | 'lost' | null = null;
    while (!emptyOutcome && now < 100_000) {
      now += 50;
      emptyOutcome = emptyRun.advanceFrame(now).justFinished;
    }
    expect(emptyOutcome).toBe('lost');

    const winRun = new BattleSession(content, 'level_01_test');
    winRun.startBattle('level_01_test', 2026, 2);
    now = 0;
    let winOutcome: 'won' | 'lost' | null = null;
    winRun.advanceFrame(0);
    winRun.selectCard('amber_sprout:base', 0);
    expect(winRun.clickCell(0, 0, 0)).toBe('ok');
    winRun.selectCard('demo_with_art:base', 0);
    expect(winRun.clickCell(2, 0, 0)).toBe('ok');

    let placed27 = false;
    let placed43 = false;
    while (!winOutcome && now < 100_000) {
      now += 50;
      const res = winRun.advanceFrame(now);
      const tick = res.snapshot?.tick ?? 0;
      if (!placed27 && tick >= 27 * 30) {
        winRun.selectCard('demo_with_art:base', now);
        expect(winRun.clickCell(1, 0, now)).toBe('ok');
        placed27 = true;
      }
      if (!placed43 && tick >= 43 * 30) {
        winRun.selectCard('demo_with_art:base', now);
        expect(winRun.clickCell(3, 0, now)).toBe('ok');
        placed43 = true;
      }
      winOutcome = res.justFinished;
    }
    expect(winOutcome).toBe('won');
    expect(winRun.currentSnapshot?.tick).toBe(2303);
  });
});
