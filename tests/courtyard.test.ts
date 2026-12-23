import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadBundledContent } from '@/content/registry';
import { BattleSession } from '@/app/battleSession';
import { soilBeds } from '@/render/courtyardSoil';
import { BattleSound } from '@/render/battleSound';

describe('first courtyard', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps the entire playable strip clear and joins closed rows into soil beds', () => {
    expect(soilBeds([2])).toEqual([{ top: 160, bottom: 424 }, { top: 556, bottom: 820 }]);
    expect(soilBeds([0, 1, 2, 3, 4])).toEqual([]);
    expect(soilBeds([0, 3, 4])).toEqual([{ top: 292, bottom: 556 }]);
  });

  it('uses the same one-shot pickup for GP labels, flight and sound, respecting mute', () => {
    const session = new BattleSession(loadBundledContent(), 'level_01_test');
    session.startBattle();
    for (let t = 0; t <= 1200; t += 100) session.advanceFrame(t);
    const coin = session.currentSnapshot!.drops[0]!;
    expect(session.collectAt(coin.x, coin.y)).toBe('ok');
    expect(session.collectAt(coin.x, coin.y)).toBe('no-drop');
    const { events } = session.advanceFrame(1210);
    expect(events.map(e => e.type)).toEqual(['collect']);
    expect(session.effects.floatingTexts.map(e => e.text)).toEqual(['+25 GP']);
    expect(session.effects.flyingCoins).toHaveLength(1);
    expect(session.currentSnapshot?.resource).toBe(75);
    expect(session.advanceFrame(1220).events).toHaveLength(0);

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
