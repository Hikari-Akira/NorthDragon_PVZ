import { describe, expect, it } from 'vitest';
import { deploy, run, setup, spawn } from './battle-fixture';

describe('commands, cooldowns and income', () => {
  it('rejects bad cells, unknown cards, empty withdrawals and overwrites without side effects', () => {
    const battle = setup();
    expect(deploy(battle, 'oc:produce', 4, 8)).toBe('ok');
    const state = battle.snapshot();
    for (const [row, col] of [[0, 9], [5, 0], [-1, 0], [0.1, 0], [4, NaN]]) {
      expect(deploy(battle, 'oc:shield', row, col)).toBe('out-of-bounds');
    }
    expect(deploy(battle, 'oc:shield', 4, 8)).toBe('occupied');
    expect(deploy(battle, 'oc:missing')).toBe('unknown-card');
    expect(battle.command({ type: 'withdraw', row: 0, col: 0 })).toBe('empty');
    expect(battle.snapshot()).toEqual(state);
    expect(battle.drainEvents().map(e => e.type)).toEqual(['deploy']);
  });

  it('charges immediately while paused, refunds half rounded down once and keeps card cooldown', () => {
    const battle = setup({ waves: [spawn(0)] });
    battle.command({ type: 'setPaused', paused: true });
    expect(deploy(battle, 'oc:produce')).toBe('ok');
    expect(deploy(battle, 'oc:shield', 0, 1)).toBe('ok');
    expect(deploy(battle, 'oc:shield', 0, 2)).toBe('ok');
    expect(deploy(battle, 'oc:shield', 0, 3)).toBe('insufficient');
    expect(battle.command({ type: 'withdraw', row: 0, col: 1 })).toBe('ok');
    expect(battle.command({ type: 'withdraw', row: 0, col: 1 })).toBe('empty');
    expect(battle.command({ type: 'withdraw', row: 0, col: 0 })).toBe('ok');
    const frozen = battle.snapshot();
    expect(frozen).toMatchObject({ resource: 43, cooldownTicks: { 'oc:produce': 60 } });
    run(battle, 600);
    expect(battle.snapshot()).toEqual(frozen);
    expect(deploy(battle, 'oc:produce', 1, 1)).toBe('cooldown');
    battle.command({ type: 'setPaused', paused: false });
    run(battle, 59);
    expect(battle.snapshot().cooldownTicks['oc:produce']).toBe(1);
    battle.step();
    expect(battle.snapshot().cooldownTicks['oc:produce']).toBeUndefined();
    expect(deploy(battle, 'oc:produce')).toBe('insufficient');
    run(battle, 80);
    expect(deploy(battle, 'oc:produce')).toBe('ok');
  });

  it('pays exactly 1.5 per second over a minute without granting unearned fractions', () => {
    const battle = setup();
    run(battle, 19);
    expect(battle.snapshot().resource).toBe(100);
    battle.step();
    expect(battle.snapshot().resource).toBe(101);
    run(battle, 1780);
    expect(battle.snapshot().resource).toBe(190);
  });

  it('produces after a full interval and auto-collects after two unpaused seconds', () => {
    const battle = setup();
    deploy(battle, 'oc:produce');
    run(battle, 89);
    expect(battle.snapshot().drops).toEqual([]);
    battle.step();
    const { x, y, autoTick } = battle.snapshot().drops[0]!;
    expect(autoTick).toBe(150);
    const collect = { type: 'collect', x, y } as const;
    battle.command({ type: 'setPaused', paused: true });
    expect(battle.command(collect)).toBe('paused');
    run(battle, 90);
    expect(battle.snapshot().drops).toHaveLength(1);
    battle.command({ type: 'setPaused', paused: false });
    run(battle, 59);
    expect(battle.snapshot().resource).toBe(57);
    battle.step();
    expect(battle.snapshot().resource).toBe(82);
    expect(battle.command(collect)).toBe('no-drop');
    expect(battle.drainEvents().filter(e => e.type === 'collect')).toHaveLength(1);
  });

  it('collects within one cell just before expiry without doubling the payout', () => {
    const battle = setup();
    deploy(battle, 'oc:produce');
    run(battle, 149);
    const { x, y } = battle.snapshot().drops[0]!;
    expect(battle.command({ type: 'collect', x: x + 119, y })).toBe('no-drop');
    expect(battle.command({ type: 'collect', x: x + 118, y })).toBe('ok');
    battle.step();
    expect(battle.snapshot().resource).toBe(82);
    expect(battle.drainEvents().filter(e => e.type === 'collect')).toHaveLength(1);
  });

  it('keeps snapshots and event records isolated from combat state', () => {
    const battle = setup({ waves: [spawn(0)] });
    deploy(battle, 'oc:produce');
    run(battle, 90);
    const expected = battle.snapshot();
    const copy = battle.snapshot();
    copy.clones[0]!.hp = 0;
    copy.guardAvailable.fill(false);
    copy.defenders.length = 0;
    copy.drops[0]!.amount = 999;
    for (const event of battle.drainEvents()) {
      if (event.type === 'drop') event.amount = 200;
    }
    expect(battle.snapshot()).toEqual(expected);
    expect(battle.drainEvents()).toEqual([]);
  });
});
