import { describe, expect, it } from 'vitest';
import { BattleClock } from '@/app/battleClock';
import { loadBundledContent } from '@/content/registry';
import { Battle } from '@/core/battle';
import type { BattleEvent } from '@/core/battleTypes';
import { deploy, run, setup } from './battle-fixture';

const content = loadBundledContent();
const level = 'level_01_test';

function play(speed: 1 | 2, fps: number, seed: number) {
  const battle = new Battle(content, level, seed);
  const clock = new BattleClock(battle);
  const events: BattleEvent[] = [];
  const frames = fps / speed;
  clock.frame(0, speed);
  for (let second = 0; second < 100 && battle.status === 'running'; second++) {
    if (second === 0) {
      expect(deploy(battle, 'amber_sprout:base', 0, 0)).toBe('ok');
      expect(deploy(battle, 'demo_with_art:base', 2, 0)).toBe('ok');
    }
    if (second === 27) expect(deploy(battle, 'demo_with_art:base', 1, 0)).toBe('ok');
    if (second === 43) expect(deploy(battle, 'demo_with_art:base', 3, 0)).toBe('ok');
    for (let frame = 1; frame <= frames; frame++) {
      clock.frame((second * frames + frame) * 1000 / fps, speed);
      events.push(...battle.drainEvents());
    }
    if (battle.status === 'running') expect(battle.snapshot().tick).toBe((second + 1) * 30);
  }
  return { state: battle.snapshot(), events };
}

describe('real level and frame scheduling', () => {
  it('loses without input, even with a guardian in each lane', () => {
    const battle = new Battle(content, level);
    run(battle, 3000);
    expect(battle.status).toBe('lost');
    expect(battle.drainEvents().filter(e => e.type === 'guard')).toHaveLength(3);
  });

  it('wins reproducibly with the same commands at different frame rates and speeds', () => {
    const regular = play(1, 60, 2026);
    expect(regular.state.status).toBe('won');
    expect(regular.state.tick).toBeGreaterThanOrEqual(60 * 30);
    expect(regular.state.tick).toBeLessThanOrEqual(90 * 30);
    expect(regular.events.some(e => e.type === 'armorBreak')).toBe(true);
    expect(play(2, 10, 2026)).toEqual(regular);
    expect(play(1, 24, 2026)).toEqual(regular);
    expect(play(1, 60, 2026)).toEqual(regular);
    const other = play(1, 60, 555);
    expect(other.events.find(e => e.type === 'drop')).not.toEqual(
      regular.events.find(e => e.type === 'drop')
    );
    expect(other.state.status).toBe('won');
  });

  it('does not replay elapsed paused time, and preserves partial ticks across a speed switch', () => {
    const battle = setup();
    const clock = new BattleClock(battle);
    clock.frame(0, 1);
    clock.frame(50, 1);
    expect(battle.snapshot().tick).toBe(1);
    battle.command({ type: 'setPaused', paused: true });
    clock.frame(3000, 2);
    battle.command({ type: 'setPaused', paused: false });
    clock.frame(20000, 2);
    expect(battle.snapshot().tick).toBe(1);
    clock.frame(20025, 2);
    expect(battle.snapshot().tick).toBe(3);
  });
});
