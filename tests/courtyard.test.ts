import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadBundledContent } from '@/content/registry';
import { BattleSession } from '@/app/battleSession';
import type { PvzRenderInput } from '@/render/pvzRenderer';
import { castPose, firstTip } from '@/render/firstCourtyard';
import { getShovelSlot, getCardSlotRect, pointInRect } from '@/render/viewport';
import { soilBeds } from '@/render/courtyardSoil';
import { BattleSound } from '@/render/battleSound';

describe('first courtyard', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps the entire playable strip clear and joins closed rows into soil beds', () => {
    expect(soilBeds([2])).toEqual([{ top: 160, bottom: 424 }, { top: 556, bottom: 820 }]);
    expect(soilBeds([0, 1, 2, 3, 4])).toEqual([]);
    expect(soilBeds([0, 3, 4])).toEqual([{ top: 292, bottom: 556 }]);
  });

  it('moves the opening cue with the player and keeps only urgent warnings on replay', () => {
    const content = loadBundledContent();
    const card = content.defenderCardById.get('oc_161:base')!;
    const scene: PvzRenderInput = {
      timeSec: 2, content, cards: [card], resource: 100, speedMultiplier: 1,
      selectedCardId: null, shovelActive: false, placedUnits: [], previewClones: [],
      hoverWorld: null, hoverGrid: null, waveProgress: 0, levelName: '庭院初巡'
    };
    expect(firstTip(scene)?.focus).toBe('slot');
    expect(firstTip({ ...scene, selectedCardId: card.cardId })?.focus).toBe('grass');
    expect(firstTip({ ...scene, cleared: true })).toBeNull();
    const warning = {
      ...scene, cleared: true, spawnedCount: 1,
      nextSpawn: { row: 2, ticksLeft: 90, armored: false }
    };
    expect(firstTip(warning)).toMatchObject({ focus: 'entry', urgent: true });
    expect(firstTip({ ...warning, status: 'won' })).toBeNull();
  });

  it('times each cast against the simulation and keeps the compact controls separate', () => {
    expect(castPose(8, 1.4, false)).toBe('rest');
    expect(castPose(8, 1.4, true)).toBe('prepare');
    expect(castPose(42, 1.4, false)).toBe('release');
    expect(castPose(30, 1.4, true)).toBe('rest');
    const single = getShovelSlot(1);
    expect(single.x).toBeGreaterThan(getCardSlotRect(0).x + getCardSlotRect(0).w);
    expect(pointInRect({ x: 293, y: 60 }, single)).toBe(true);
    expect(pointInRect({ x: 293, y: 60 }, getShovelSlot(4))).toBe(false);
  });

  it('uses the same one-shot pickup for GP labels, flight and sound, respecting mute', () => {
    const session = new BattleSession(loadBundledContent(), 'level_01_test');
    session.startBattle();
    for (let t = 0; t <= 4200; t += 100) session.advanceFrame(t);
    const coin = session.currentSnapshot!.drops[0]!;
    expect(session.collectAt(coin.x, coin.y)).toBe('ok');
    expect(session.collectAt(coin.x, coin.y)).toBe('no-drop');
    const { events } = session.advanceFrame(4210);
    expect(events.map(e => e.type)).toEqual(['collect']);
    expect(session.effects.floatingTexts.map(e => e.text)).toEqual(['+25 GP']);
    expect(session.effects.flyingCoins).toHaveLength(1);
    expect(session.currentSnapshot?.resource).toBe(125);
    expect(session.advanceFrame(4220).events).toHaveLength(0);

    const start = vi.fn();
    const param = {
      value: 1, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn()
    };
    vi.stubGlobal('AudioContext', class {
      state = 'running';
      currentTime = 0;
      createGain() { return { connect: vi.fn(), gain: { ...param } }; }
      createOscillator() { return { connect: vi.fn(), frequency: param, start, stop: vi.fn() }; }
    });
    const sound = new BattleSound();
    sound.enable();
    sound.play(events, true);
    expect(start).not.toHaveBeenCalled();
    sound.play(events, false);
    const count = start.mock.calls.length;
    expect(count).toBeGreaterThan(0);
    sound.play([...events, ...events], false);
    expect(start).toHaveBeenCalledTimes(count * 2);
  });
});
