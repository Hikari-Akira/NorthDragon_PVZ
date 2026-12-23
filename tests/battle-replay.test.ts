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
    for (const { x, y } of battle.snapshot().drops) {
      expect(battle.command({ type: 'collect', x, y })).toBe('ok');
    }
    if (second === 2) expect(deploy(battle, 'oc_161:base', 2, 0)).toBe('ok');
    if (second === 22) expect(deploy(battle, 'oc_161:base', 2, 1)).toBe('ok');
    for (let frame = 1; frame <= frames; frame++) {
      clock.frame((second * frames + frame) * 1000 / fps, speed);
      events.push(...battle.drainEvents());
    }
    if (battle.status === 'running') expect(battle.snapshot().tick).toBe((second + 1) * 30);
  }
  return { state: battle.snapshot(), events };
}

describe('real level and frame scheduling', () => {
  it('opens just the center lane, one shooter and five ordinary clones', () => {
    const battle = new Battle(content, level);
    expect(battle.snapshot().guardAvailable).toEqual([false, false, true, false, false]);
    expect(battle.snapshot().nextSpawn).toEqual({ row: 2, ticksLeft: 210, armored: false });
    expect(deploy(battle, 'oc_161:base', 1, 0)).toBe('out-of-bounds');
    expect(deploy(battle, 'amber_sprout:base', 2, 0)).toBe('unknown-card');
    expect(deploy(battle, 'oc_161:base', 2, 0)).toBe('ok');
    expect(battle.snapshot().resource).toBe(0);
    run(battle, 119);
    expect(battle.snapshot().drops).toHaveLength(0);
    battle.step();
    const sky = battle.snapshot().drops[0]!;
    expect(sky).toMatchObject({ source: 'sky', landingY: 322, amount: 25 });
    run(battle, 36);
    const falling = battle.snapshot().drops[0]!;
    expect(falling.y).toBeGreaterThan(sky.y);
    expect(battle.command({ type: 'collect', x: sky.x, y: sky.y })).toBe('no-drop');
    expect(battle.command({ type: 'collect', x: falling.x, y: falling.y })).toBe('ok');
    expect(battle.snapshot().resource).toBe(25);
    run(battle, 23 * 30 - 156);
    expect(battle.snapshot()).toMatchObject({ spawned: 1, resource: 25, totalSpawns: 5 });
    expect(content.levelById.get(level)?.waves.every(w => w.lane === 2 &&
      w.prototypeId === 'clone_161' && !w.equipmentId)).toBe(true);
    expect(content.levelById.get(level)?.waves.filter(w => w.majorWave).map(w => w.timeSec))
      .toEqual([43]);
  });

  it('leaves room for picking up missed coins above the lane without overlapping them', () => {
    for (const seed of [1, 2, 3, 4, 5, 2026]) {
      const battle = new Battle(content, level, seed);
      run(battle, 12 * 30);
      const { drops, resource } = battle.snapshot();
      expect(resource).toBe(100);
      expect(drops).toHaveLength(2);
      expect(drops.every(d => d.y + 48 < 424)).toBe(true);
      expect(Math.abs(drops[0]!.x - drops[1]!.x)).toBeGreaterThan(92);
      const { x, y } = drops[1]!;
      expect(battle.command({ type: 'collect', x, y })).toBe('ok');
      expect(battle.snapshot().resource).toBe(125);
    }
  });

  it('loses without input and never gains a single unit of passive income', () => {
    const battle = new Battle(content, level);
    run(battle, 3000);
    expect(battle.status).toBe('lost');
    expect(battle.drainEvents().filter(e => e.type === 'guard')).toHaveLength(1);
    expect(battle.snapshot().resource).toBe(100);
  });

  it('wins reproducibly with the same commands at different frame rates and speeds', () => {
    const regular = play(1, 60, 2026);
    expect(regular.state.status).toBe('won');
    expect(regular.state.tick).toBeGreaterThanOrEqual(50 * 30);
    expect(regular.state.tick).toBeLessThanOrEqual(100 * 30);
    expect(regular.events.some(e => e.type === 'armorBreak' || e.type === 'guard')).toBe(false);
    expect(regular.events.filter(e => e.type === 'spawn').map(e => e.tick))
      .toEqual([210, 720, 1290, 1395, 1500]);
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
