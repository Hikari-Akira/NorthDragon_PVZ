import type { ContentBundle } from '../content/registry';
import type { LevelConfig } from '../content/schemas';
import { DEFAULT_GRID_LAYOUT as grid, FIXED_TICK_RATE as HZ, secondsToTicks as ticks } from './constants';
import { createSeededRng, type SeededRng } from './rng';
import type {
  BattleCommand, BattleEffect, BattleEvent, BattleSnapshot, BattleStatus,
  Clone, CommandResult, Defender, Drop, Projectile
} from './battleTypes';

type BattleContent = Pick<ContentBundle,
  'levelById' | 'defenderCardById' | 'clonePrototypeById' | 'equipmentById'
>;

const cellX = (col: number) => grid.originX + (col + 0.5) * grid.cellWidth;
const cellY = (row: number) => grid.originY + (row + 0.5) * grid.cellHeight;

function location(unit: Defender | Clone) {
  return { id: unit.id, row: unit.row, x: 'col' in unit ? cellX(unit.col) : unit.x };
}

// All snapshot records are flat. Return independent copies even when the caller
// holds a frame across several steps or mutates it in a renderer.
function copy<T extends object>(items: T[]): T[] {
  return items.map(item => ({ ...item }));
}

export class Battle {
  private readonly level: LevelConfig;
  private readonly rng: SeededRng;
  private readonly waves;
  private readonly guardAvailable: boolean[];
  private readonly readyAt = new Map<string, number>();
  private readonly defenders: Defender[] = [];
  private clones: Clone[] = [];
  private projectiles: Projectile[] = [];
  private drops: Drop[] = [];
  private events: BattleEvent[] = [];
  private tick = 0;
  private spawned = 0;
  private nextId = 1;
  private resource: number;
  private phase: BattleStatus = 'running';

  constructor(private readonly content: BattleContent, levelId: string, seed = 1) {
    const level = content.levelById.get(levelId);
    if (!level) throw new Error(`未知关卡: ${levelId}`);
    this.level = level;
    this.rng = createSeededRng(seed);
    this.resource = level.startingResource;
    this.guardAvailable = Array.from({ length: level.rows }, (_, row) =>
      level.activeLanes?.includes(row) ?? true);
    this.waves = level.waves
      .map(wave => ({ ...wave, at: ticks(wave.timeSec) }))
      .sort((a, b) => a.at - b.at);
    this.spawnDue();
    if (!this.waves.length) this.finish('won');
  }

  get status(): BattleStatus {
    return this.phase;
  }

  snapshot(): BattleSnapshot {
    const next = this.waves[this.spawned];
    const cooldownTicks: Record<string, number> = {};
    for (const [cardId, at] of this.readyAt) {
      if (at > this.tick) cooldownTicks[cardId] = at - this.tick;
    }
    return {
      levelId: this.level.id, tick: this.tick, status: this.phase,
      resource: this.resource, cooldownTicks,
      defenders: copy(this.defenders), clones: copy(this.clones),
      projectiles: copy(this.projectiles), drops: copy(this.drops),
      guardAvailable: [...this.guardAvailable],
      nextSpawn: next ? {
        row: next.lane, ticksLeft: next.at - this.tick, armored: !!next.equipmentId
      } : null,
      spawned: this.spawned, totalSpawns: this.waves.length, rngState: this.rng.getState()
    };
  }

  drainEvents(): BattleEvent[] {
    const pending = this.events;
    this.events = [];
    return pending;
  }

  private emit(effect: BattleEffect): void {
    this.events.push({ ...effect, tick: this.tick });
  }

  command(cmd: BattleCommand): CommandResult {
    if (this.phase === 'won' || this.phase === 'lost') return 'finished';
    if (cmd.type === 'setPaused') {
      this.phase = cmd.paused ? 'paused' : 'running';
      return 'ok';
    }
    if (cmd.type === 'collect') {
      if (this.phase === 'paused') return 'paused';
      const found = this.collectWhere(drop =>
        Math.hypot(cmd.x - drop.x, cmd.y - drop.y) <= 46
      );
      return found ? 'ok' : 'no-drop';
    }

    const { row, col } = cmd;
    if (!Number.isInteger(row) || row < 0 || row >= this.level.rows ||
        !Number.isInteger(col) || col < 0 || col >= this.level.cols ||
        (this.level.activeLanes && !this.level.activeLanes.includes(row))) {
      return 'out-of-bounds';
    }
    const occupied = this.defenders.findIndex(d => d.row === row && d.col === col);
    if (cmd.type === 'withdraw') {
      if (occupied < 0) return 'empty';
      const unit = this.removeDefender(occupied);
      const refund = Math.floor(unit.paid / 2);
      this.resource += refund;
      this.emit({ type: 'withdraw', ...location(unit), refund });
      return 'ok';
    }

    const card = this.content.defenderCardById.get(cmd.cardId);
    if (!card || (this.level.cards && !this.level.cards.includes(cmd.cardId))) return 'unknown-card';
    if (occupied >= 0) return 'occupied';
    if ((this.readyAt.get(cmd.cardId) ?? 0) > this.tick) return 'cooldown';
    const { form } = card;
    if (this.resource < form.cost) return 'insufficient';

    this.resource -= form.cost;
    this.readyAt.set(cmd.cardId, this.tick + ticks(form.cooldownSec));
    const unit: Defender = {
      id: this.nextId++, cardId: cmd.cardId, row, col, hp: form.maxHp, paid: form.cost,
      nextActionTick: this.tick + (form.archetype === 'producer'
        ? ticks(form.params.produceIntervalSec) : 1)
    };
    this.defenders.push(unit);
    this.emit({ type: 'deploy', ...location(unit), cardId: unit.cardId });
    return 'ok';
  }

  private removeDefender(index: number): Defender {
    const unit = this.defenders.splice(index, 1)[0]!;
    for (const clone of this.clones) {
      if (clone.targetId === unit.id) {
        clone.targetId = null;
        clone.nextAttackTick = 0;
      }
    }
    return unit;
  }

  /** Advance exactly one game tick. Wall time and speed belong to the caller. */
  step(): void {
    if (this.phase !== 'running') return;
    this.tick++;
    this.advanceDrops();
    this.actDefenders();
    this.advanceProjectiles();
    this.actClones();
    this.clones = this.clones.filter(c => c.hp > 0);
    if (!this.resolveBreaches()) return;
    // Spawn at the exact end of the elapsed interval, just like tick zero.
    this.spawnDue();
    if (this.spawned === this.waves.length && !this.clones.length) this.finish('won');
  }

  private spawnDue(): void {
    while (this.spawned < this.waves.length) {
      const wave = this.waves[this.spawned]!;
      if (wave.at > this.tick) break;
      this.spawned++;
      const prototype = this.content.clonePrototypeById.get(wave.prototypeId)!.prototype;
      const gear = wave.equipmentId ? this.content.equipmentById.get(wave.equipmentId) : null;
      const unit: Clone = {
        id: this.nextId++, prototypeId: wave.prototypeId, row: wave.lane,
        x: cellX(this.level.cols), hp: prototype.baseHp,
        equipmentId: gear?.id ?? null, armorHp: gear?.armorHp ?? 0,
        targetId: null, nextAttackTick: 0
      };
      this.clones.push(unit);
      this.emit({ type: 'spawn', ...location(unit), prototypeId: unit.prototypeId });
    }
  }

  private advanceDrops(): void {
    this.drops = this.drops.filter(item => item.expiresTick > this.tick);
    for (const item of this.drops) {
      if (this.tick > item.landTick) continue;
      const t = (this.tick - item.bornTick) / (item.landTick - item.bornTick);
      const arc = item.source === 'sky' ? 0 : 30 * 4 * t * (1 - t);
      item.y = item.startY + (item.landingY - item.startY) * t - arc;
    }
    const sky = this.level.skyDrop;
    if (!sky) return;
    const elapsed = this.tick - ticks(sky.firstSec);
    if (elapsed < 0 || elapsed % ticks(sky.intervalSec) !== 0) return;
    const lanes = this.level.activeLanes;
    const row = lanes ? lanes[this.rng.nextInt(0, lanes.length)]! : this.rng.nextInt(0, this.level.rows);
    // Use the unused strip above the lane so a pickup never masks a deployment target.
    const landingY = lanes && row > 0 && !lanes.includes(row - 1)
      ? cellY(row - 1) - 12 : cellY(row);
    let col = this.rng.nextInt(0, this.level.cols);
    for (let i = 1; i < this.level.cols; i++) {
      if (!this.drops.some(d => d.landingY === landingY && Math.abs(d.x - cellX(col)) < grid.cellWidth / 2)) break;
      col = (col + 1) % this.level.cols;
    }
    this.drop('sky', row, cellX(col), sky.amount, landingY);
  }

  private drop(
    source: Drop['source'], row: number, x: number, amount: number, landingY = cellY(row) + 32
  ): void {
    const sky = source === 'sky';
    const startY = sky ? grid.originY + 14 : cellY(row) - 12;
    const landTick = this.tick + ticks(sky ? 1.6 : 0.55);
    const item: Drop = {
      id: this.nextId++, source, amount, y: startY, startY, landingY,
      bornTick: this.tick, landTick, expiresTick: landTick + 9 * HZ,
      x: x + (source === 'producer' ? 40 : 0) + this.rng.nextInt(-12, 13)
    };
    this.drops.push(item);
    this.emit({ type: 'drop', ...item });
  }

  private collectWhere(matches: (drop: Drop) => boolean): boolean {
    const before = this.drops.length;
    this.drops = this.drops.filter(drop => {
      if (!matches(drop)) return true;
      this.resource += drop.amount;
      this.emit({ type: 'collect', ...drop });
      return false;
    });
    return before !== this.drops.length;
  }

  private actDefenders(): void {
    for (const unit of this.defenders) {
      if (unit.nextActionTick > this.tick) continue;
      const form = this.content.defenderCardById.get(unit.cardId)!.form;
      const x = cellX(unit.col);
      if (form.archetype === 'producer') {
        this.drop('producer', unit.row, x, form.params.produceAmount);
        unit.nextActionTick = this.tick + ticks(form.params.produceIntervalSec);
      } else if (form.archetype === 'shooter') {
        if (!this.clones.some(c => c.row === unit.row && c.x >= x)) continue;
        const shot: Projectile = {
          id: this.nextId++, sourceId: unit.id, row: unit.row, x,
          damage: form.params.damage, speed: form.params.projectileSpeed
        };
        this.projectiles.push(shot);
        this.emit({ type: 'shoot', ...location(unit), projectileId: shot.id, cardId: unit.cardId });
        unit.nextActionTick = this.tick + ticks(form.params.attackIntervalSec);
      }
    }
  }

  private hit(clone: Clone, shot: Projectile): void {
    const absorbed = Math.min(clone.armorHp, shot.damage);
    clone.armorHp -= absorbed;
    clone.hp = Math.max(0, clone.hp - (shot.damage - absorbed));
    this.emit({
      type: 'hit', side: 'clone', ...location(clone), sourceId: shot.sourceId,
      damage: shot.damage, armorAbsorbed: absorbed
    });
    if (clone.equipmentId && clone.armorHp === 0) {
      const equipmentId = clone.equipmentId;
      clone.equipmentId = null;
      const reward = this.content.equipmentById.get(equipmentId)!.breakRewardResource ?? 0;
      this.emit({ type: 'armorBreak', ...location(clone), equipmentId, reward });
      if (reward > 0) this.drop('armor', clone.row, clone.x, reward);
    }
    if (clone.hp === 0) {
      this.emit({ type: 'death', side: 'clone', ...location(clone), prototypeId: clone.prototypeId });
    }
  }

  private advanceProjectiles(): void {
    this.projectiles = this.projectiles.filter(shot => {
      const end = shot.x + shot.speed / HZ;
      let first: Clone | undefined;
      for (const c of this.clones) {
        if (c.hp <= 0 || c.row !== shot.row || c.x < shot.x || c.x > end) continue;
        if (!first || c.x < first.x) first = c;
      }
      if (first) {
        this.hit(first, shot);
        return false;
      }
      shot.x = end;
      return end <= cellX(this.level.cols);
    });
  }

  // The second half of the sweep: a fast clone can pass a slow shot even when
  // the projectile's own segment did not reach it. Resolve from right to left.
  private moveClone(unit: Clone, baseSpeed: number, stop: number): void {
    let remaining = 1 / HZ;
    while (unit.x > stop && remaining > 0) {
      const gear = unit.equipmentId ? this.content.equipmentById.get(unit.equipmentId) : null;
      const speed = baseSpeed * (gear?.speedMultiplier ?? 1);
      const end = Math.max(stop, unit.x - speed * remaining);
      let shot: Projectile | undefined;
      for (const p of this.projectiles) {
        if (p.row !== unit.row || p.x < end || p.x > unit.x) continue;
        if (!shot || p.x > shot.x) shot = p;
      }
      if (!shot) {
        unit.x = end;
        return;
      }
      // Recompute the remaining distance at base speed if this impact breaks armor.
      remaining -= (unit.x - shot.x) / speed;
      unit.x = shot.x;
      this.projectiles.splice(this.projectiles.indexOf(shot), 1);
      this.hit(unit, shot);
      if (unit.hp === 0) return;
    }
  }

  private actClones(): void {
    for (const unit of this.clones) {
      if (unit.hp === 0) continue;
      const proto = this.content.clonePrototypeById.get(unit.prototypeId)!.prototype;
      let target: Defender | undefined;
      for (const d of this.defenders) {
        if (d.row !== unit.row || cellX(d.col) > unit.x) continue;
        if (!target || d.col > target.col) target = d;
      }
      const stop = target ? cellX(target.col) + grid.cellWidth / 2 : -Infinity;
      this.moveClone(unit, proto.baseSpeed, stop);
      if (!target || unit.x > stop || unit.hp === 0) {
        unit.targetId = null;
        continue;
      }
      const interval = ticks(proto.attackIntervalSec);
      if (unit.targetId !== target.id) {
        unit.targetId = target.id;
        unit.nextAttackTick = this.tick + interval;
      }
      if (unit.nextAttackTick > this.tick) continue;
      const gear = unit.equipmentId ? this.content.equipmentById.get(unit.equipmentId) : null;
      const damage = proto.attackDamage * (gear?.attackMultiplier ?? 1);
      target.hp = Math.max(0, target.hp - damage);
      unit.nextAttackTick = this.tick + interval;
      this.emit({
        type: 'hit', side: 'defender', ...location(target), sourceId: unit.id, damage, armorAbsorbed: 0
      });
      if (target.hp === 0) {
        this.removeDefender(this.defenders.indexOf(target));
        this.emit({ type: 'death', side: 'defender', ...location(target), cardId: target.cardId });
      }
    }
  }

  private resolveBreaches(): boolean {
    const breached = new Set(this.clones.filter(c => c.x <= grid.originX).map(c => c.row));
    let lost = false;
    for (const row of breached) {
      if (!this.guardAvailable[row]) {
        lost = true;
        continue;
      }
      this.guardAvailable[row] = false;
      this.clones = this.clones.filter(c => c.row !== row);
      this.emit({ type: 'guard', row });
    }
    if (lost) this.finish('lost');
    return !lost;
  }

  private finish(result: 'won' | 'lost'): void {
    this.phase = result;
    this.drops = [];
    this.projectiles = [];
    this.emit({ type: 'end', result });
  }
}
