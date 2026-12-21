import { describe, expect, it } from 'vitest';
import { deploy, run, setup, spawn } from './battle-fixture';

describe('lane combat', () => {
  it('orders a copy of the schedule, spawns on exact ticks and waits through empty gaps', () => {
    const waves = [spawn(1, 2), spawn(0), spawn(1, 3)];
    const battle = setup({ waves, hp: 10 });
    expect(battle.snapshot().spawned).toBe(1);
    deploy(battle, 'oc:shoot');
    run(battle, 29);
    expect(battle.snapshot()).toMatchObject({ status: 'running', clones: [], spawned: 1 });
    battle.step();
    expect(battle.snapshot().clones.map(c => c.row)).toEqual([2, 3]);
    expect(battle.drainEvents().filter(e => e.type === 'spawn').map(e => e.tick))
      .toEqual([0, 30, 30]);
    expect(waves[0]?.timeSec).toBe(1);
  });

  it('ignores other lanes and enemies behind, stops each shot at the nearest live enemy', () => {
    const battle = setup({ waves: [spawn(0, 0, true), spawn(0), spawn(0, 4)] });
    run(battle, 150);
    deploy(battle, 'oc:shoot', 1, 2);
    deploy(battle, 'oc:shoot', 0, 0);
    battle.step();
    const { clones, projectiles } = battle.snapshot();
    expect(clones.map(c => c.hp)).toEqual([100, 80, 100]);
    expect(projectiles).toEqual([]);
    run(battle, 100);
    battle.drainEvents();
    deploy(battle, 'oc:shoot', 0, 8);
    battle.step();
    expect(battle.drainEvents().some(e => e.type === 'shoot')).toBe(false);
  });

  it('shoots on a fixed interval while the first shot takes time to reach the target', () => {
    const battle = setup({ waves: [spawn(0)], projectileSpeed: 1800 });
    deploy(battle, 'oc:shoot');
    battle.step();
    expect(battle.snapshot().clones[0]?.hp).toBe(100);
    run(battle, 29);
    expect(battle.snapshot().clones[0]?.hp).toBe(80);
    battle.step();
    expect(battle.drainEvents().filter(e => e.type === 'shoot').map(e => e.tick)).toEqual([1, 31]);
  });

  it('sweeps through a projectile even if its original shooter was withdrawn', () => {
    const battle = setup({ waves: [spawn(0)], speed: 5400, projectileSpeed: 30 });
    deploy(battle, 'oc:shoot');
    battle.step();
    expect(battle.snapshot().projectiles).toHaveLength(1);
    battle.command({ type: 'withdraw', row: 0, col: 0 });
    run(battle, 5);
    expect(battle.snapshot().clones[0]?.hp).toBe(80);
    expect(battle.snapshot().projectiles).toEqual([]);
  });

  it('applies armor overflow, removes speed multiplier and pays just once for simultaneous hits', () => {
    const battle = setup({ waves: [spawn(0, 0, true)] });
    battle.step();
    const start = battle.snapshot().clones[0]!.x;
    expect(start).toBe(1370.5);
    deploy(battle, 'oc:shoot', 0, 0);
    deploy(battle, 'oc:shoot', 0, 1);
    battle.step();
    const state = battle.snapshot();
    expect(state.clones[0]).toMatchObject({ x: start - 1, armorHp: 0, equipmentId: null, hp: 75 });
    expect(state.drops).toHaveLength(1);
    expect(state.drops[0]?.amount).toBe(10);
    const reward = state.drops[0]!;
    expect(reward.source).toBe('armor');
    expect(battle.snapshot().resource).toBe(100);
    expect(battle.command({ type: 'collect', x: reward.x, y: reward.y })).toBe('ok');
    run(battle, 60);
    const events = battle.drainEvents();
    expect(events.filter(e => e.type === 'armorBreak')).toHaveLength(1);
    expect(events.filter(e => e.type === 'collect')).toHaveLength(1);
    expect(battle.snapshot().resource).toBe(110);
  });

  it('uses the bare speed for the rest of a step when a moving clone crosses a shot', () => {
    const battle = setup({ waves: [spawn(0, 0, true)], speed: 10800, projectileSpeed: 30 });
    deploy(battle, 'oc:shoot');
    run(battle, 5);
    battle.command({ type: 'withdraw', row: 0, col: 0 });
    // At tick 6, the clone travels from 471 to 315 with armor, then 48 px without.
    battle.step();
    expect(battle.snapshot().clones[0]?.x).toBeCloseTo(267);
    expect(battle.snapshot().clones[0]?.equipmentId).toBeNull();
  });

  it('removes attack multiplier on the tick of an exact armor break', () => {
    const battle = setup({ waves: [spawn(0, 0, true)], speed: 3540, armor: 20 });
    deploy(battle, 'oc:shield', 0, 8);
    run(battle, 4);
    expect(battle.snapshot().defenders[0]?.hp).toBe(50);
    run(battle, 2);
    deploy(battle, 'oc:shoot', 0, 7);
    battle.step();
    const state = battle.snapshot();
    expect(state.clones[0]).toMatchObject({ hp: 100, equipmentId: null, armorHp: 0 });
    expect(state.defenders[0]?.hp).toBe(25);
  });

  it('stops at the front defender, waits before biting and resumes after death without refund', () => {
    const battle = setup({ waves: [spawn(0)], speed: 6000 });
    deploy(battle, 'oc:shield', 0, 0);
    deploy(battle, 'oc:shield', 0, 8);
    run(battle, 3);
    expect(battle.snapshot().clones[0]?.x).toBe(1312);
    expect(battle.snapshot().defenders[1]?.hp).toBe(100);
    run(battle, 10);
    expect(battle.snapshot()).toMatchObject({ resource: 58, defenders: [{ col: 0, hp: 100 }] });
    battle.step();
    expect(battle.snapshot().clones[0]?.x).toBe(1112);
    expect(battle.drainEvents().filter(e => e.type === 'death')).toHaveLength(1);
  });

  it('releases all attackers immediately on paused withdrawal and acquires a replacement afresh', () => {
    const battle = setup({ waves: [spawn(0), spawn(0)], speed: 3540 });
    deploy(battle, 'oc:shield', 0, 8);
    run(battle, 3);
    battle.command({ type: 'setPaused', paused: true });
    battle.command({ type: 'withdraw', row: 0, col: 8 });
    expect(battle.snapshot().clones.map(c => c.targetId)).toEqual([null, null]);
    expect(deploy(battle, 'oc:shield', 0, 8)).toBe('ok');
    battle.command({ type: 'setPaused', paused: false });
    run(battle, 3);
    expect(battle.snapshot().defenders[0]?.hp).toBe(100);
    battle.step();
    expect(battle.snapshot().defenders[0]?.hp).toBe(50);
  });

  it('resolves simultaneous breaches per lane, clears trailing units, then loses on the next breach', () => {
    const battle = setup({
      waves: [spawn(0), spawn(0), spawn(0, 0, true), spawn(0, 3), spawn(1)],
      speed: 36000
    });
    battle.step();
    expect(battle.snapshot()).toMatchObject({
      clones: [], guardAvailable: [false, true, true, false, true], status: 'running'
    });
    const events = battle.drainEvents();
    expect(events.filter(e => e.type === 'guard')).toHaveLength(2);
    expect(events.some(e => e.type === 'armorBreak')).toBe(false);
    run(battle, 30);
    expect(battle.status).toBe('lost');
    const terminal = battle.snapshot();
    expect(deploy(battle, 'oc:shoot')).toBe('finished');
    run(battle, 90);
    expect(battle.snapshot()).toEqual(terminal);
    expect(battle.drainEvents().filter(e => e.type === 'end')).toHaveLength(1);
  });

  it('wins on the last kill, clears the uncollected drop and freezes the result', () => {
    const battle = setup({ waves: [spawn(0, 0, true)], hp: 5 });
    deploy(battle, 'oc:shoot');
    run(battle, 90);
    expect(battle.snapshot()).toMatchObject({
      tick: 1, status: 'won', resource: 100, drops: [], projectiles: [], clones: []
    });
    expect(battle.command({ type: 'setPaused', paused: true })).toBe('finished');
    expect(battle.drainEvents().map(e => e.type)).toEqual([
      'spawn', 'deploy', 'shoot', 'hit', 'armorBreak', 'drop', 'death', 'end'
    ]);
    expect(battle.drainEvents()).toEqual([]);
  });
});
