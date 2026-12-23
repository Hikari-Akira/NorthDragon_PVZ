import type { ContentBundle } from '@/content/registry';
import type { BattleEvent, BattleSnapshot } from '@/core/battleTypes';
import { DEFAULT_GRID_LAYOUT } from '@/core/constants';

export interface FloatingTextEffect {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export interface FlyingCoinEffect {
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  life: number;
  maxLife: number;
  amount: number;
}

export interface BrokenHelmEffect {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  equipmentId: string;
  life: number;
  maxLife: number;
}

export interface BurstPuffEffect {
  x: number;
  y: number;
  radius: number;
  color: string;
  life: number;
  maxLife: number;
  kind: 'spawn' | 'deploy' | 'death' | 'armor' | 'shards';
}

export interface MuzzleFlashEffect {
  row: number;
  x: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface SweeperDashEffect {
  row: number;
  x: number;
  speed: number;
  life: number;
  maxLife: number;
}


const GP_COUNTER_CENTER_X = 86;
const GP_COUNTER_CENTER_Y = 54;

function rowFootY(row: number): number {
  return (
    DEFAULT_GRID_LAYOUT.originY +
    row * DEFAULT_GRID_LAYOUT.cellHeight +
    DEFAULT_GRID_LAYOUT.cellHeight * 0.86
  );
}

/**
 * Transient visual effects fed by BattleEvent batches drained once per frame.
 * All positions come from event payloads so effects still play when units die
 * or break armor between two rendered frames.
 */
export class BattleEffects {
  readonly hitFlashes = new Map<number, number>();
  readonly recoilPulses = new Map<number, number>();
  readonly projectileColors = new Map<number, string>();
  readonly floatingTexts: FloatingTextEffect[] = [];
  readonly flyingCoins: FlyingCoinEffect[] = [];
  readonly brokenHelms: BrokenHelmEffect[] = [];
  readonly burstPuffs: BurstPuffEffect[] = [];
  readonly muzzleFlashes: MuzzleFlashEffect[] = [];
  readonly sweeperDashes: SweeperDashEffect[] = [];


  clear(): void {
    this.hitFlashes.clear();
    this.recoilPulses.clear();
    this.projectileColors.clear();
    this.floatingTexts.length = 0;
    this.flyingCoins.length = 0;
    this.brokenHelms.length = 0;
    this.burstPuffs.length = 0;
    this.muzzleFlashes.length = 0;
    this.sweeperDashes.length = 0;
  }

  hasActiveSweeperDash(row: number): boolean {
    return this.sweeperDashes.some((dash) => dash.row === row);
  }

  consumeEvents(
    events: readonly BattleEvent[],
    content: ContentBundle,
    snapshot: BattleSnapshot
  ): void {
    for (const event of events) {
      switch (event.type) {
        case 'deploy': {
          this.burstPuffs.push({
            x: event.x,
            y: rowFootY(event.row),
            radius: 44,
            color: '#fef3c7',
            life: 0.34,
            maxLife: 0.34,
            kind: 'deploy'
          });
          break;
        }
        case 'withdraw': {
          const footY = rowFootY(event.row);
          this.burstPuffs.push({
            x: event.x,
            y: footY,
            radius: 40,
            color: '#e5e7eb',
            life: 0.3,
            maxLife: 0.3,
            kind: 'death'
          });
          if (event.refund > 0) {
            this.floatingTexts.push({
              x: event.x,
              y: footY - 68,
              vy: -56,
              text: `+${event.refund} GP`,
              color: '#fde047',
              life: 0.9,
              maxLife: 0.9,
              scale: 1.05
            });
          }
          break;
        }
        case 'spawn': {
          this.burstPuffs.push({
            x: event.x,
            y: rowFootY(event.row),
            radius: 36,
            color: '#d6d3d1',
            life: 0.36,
            maxLife: 0.36,
            kind: 'spawn'
          });
          break;
        }
        case 'shoot': {
          const color = content.defenderCardById.get(event.cardId)?.oc.themeColor ?? '#38bdf8';
          this.projectileColors.set(event.projectileId, color);
          this.recoilPulses.set(event.id, 0.2);
          this.muzzleFlashes.push({
            row: event.row,
            x: event.x + 34,
            color,
            life: 0.16,
            maxLife: 0.16
          });
          break;
        }
        case 'hit': {
          const isDefender = event.side === 'defender';
          this.hitFlashes.set(event.id, 0.14);
          if (!isDefender) {
            this.burstPuffs.push({
              x: event.x - 13, y: rowFootY(event.row) - 45, radius: 40,
              color: '#93e4ff', life: 0.26, maxLife: 0.26, kind: 'shards'
            });
          }
          // The introductory lane shows impact shards and a health bar. Suppress
          // per-projectile numbers there so a volley reads as a single impact.
          if (!isDefender && snapshot.levelId === 'level_01_test') break;
          this.floatingTexts.push({
            x: event.x + (isDefender ? -10 : 8),
            y: rowFootY(event.row) - 132,
            vy: -44,
            text: `-${event.damage}`,
            color: isDefender ? '#fca5a5' : event.armorAbsorbed > 0 ? '#bde9ff' : '#fef9c3',
            life: 0.55,
            maxLife: 0.55,
            scale: 0.85
          });
          break;
        }
        case 'armorBreak': {
          const footY = rowFootY(event.row);
          const eq = content.equipmentById.get(event.equipmentId);
          this.brokenHelms.push({
            x: event.x,
            y: footY - 102,
            vx: 110,
            vy: -220,
            rot: 0,
            vrot: 7.5,
            equipmentId: event.equipmentId,
            life: 0.85,
            maxLife: 0.85
          });
          this.burstPuffs.push({
            x: event.x,
            y: footY - 82,
            radius: 48,
            color: eq?.overlayColor ?? '#cbd5e1',
            life: 0.42,
            maxLife: 0.42,
            kind: 'armor'
          });
          this.floatingTexts.push({
            x: event.x,
            y: footY - 118,
            vy: -58,
            text: '破甲!',
            color: '#f8fafc',
            life: 1.0,
            maxLife: 1.0,
            scale: 1.15
          });
          break;
        }
        case 'death': {
          const color = event.side === 'clone'
            ? content.clonePrototypeById.get(event.prototypeId)?.oc.themeColor ?? '#a8a29e'
            : content.defenderCardById.get(event.cardId)?.oc.themeColor ?? '#fca5a5';
          this.burstPuffs.push({
            x: event.x,
            y: rowFootY(event.row) - 34,
            radius: 56,
            color,
            life: 0.48,
            maxLife: 0.48,
            kind: 'death'
          });
          break;
        }
        case 'drop': {
          this.burstPuffs.push({
            x: event.x,
            y: event.y,
            radius: 28,
            color: '#fde047',
            life: 0.28,
            maxLife: 0.28,
            kind: 'deploy'
          });
          break;
        }
        case 'collect': {
          this.flyingCoins.push({
            startX: event.x,
            startY: event.y,
            targetX: GP_COUNTER_CENTER_X,
            targetY: GP_COUNTER_CENTER_Y,
            life: 0.46,
            maxLife: 0.46,
            amount: event.amount
          });
          this.floatingTexts.push({
            x: event.x,
            y: Math.max(event.y - 26, 182),
            vy: -52,
            text: `+${event.amount} GP`,
            color: '#fef08a',
            life: 0.85,
            maxLife: 0.85,
            scale: 1.0
          });
          break;
        }
        case 'guard': {
          const footY = rowFootY(event.row);
          this.sweeperDashes.push({
            row: event.row,
            x: 176,
            speed: 1450,
            life: 1.1,
            maxLife: 1.1
          });
          this.floatingTexts.push({
            x: 340,
            y: footY - 64,
            vy: -40,
            text: '守卫清场!',
            color: '#7dd3fc',
            life: 1.25,
            maxLife: 1.25,
            scale: 1.2
          });
          break;
        }
        case 'end':
          break;
      }
    }

    const liveShots = new Set<number>();
    for (const shot of snapshot.projectiles) liveShots.add(shot.id);
    for (const id of this.projectileColors.keys()) {
      if (!liveShots.has(id)) {
        this.projectileColors.delete(id);
      }
    }
  }

  update(dtSec: number): void {
    const dt = Math.max(0, Math.min(0.05, dtSec));
    if (dt === 0) return;

    for (const [id, remaining] of this.hitFlashes) {
      const next = remaining - dt;
      if (next <= 0) this.hitFlashes.delete(id);
      else this.hitFlashes.set(id, next);
    }

    for (const [id, remaining] of this.recoilPulses) {
      const next = remaining - dt;
      if (next <= 0) this.recoilPulses.delete(id);
      else this.recoilPulses.set(id, next);
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const item = this.floatingTexts[i]!;
      item.y += item.vy * dt;
      item.life -= dt;
      if (item.life <= 0) this.floatingTexts.splice(i, 1);
    }

    for (let i = this.flyingCoins.length - 1; i >= 0; i--) {
      const item = this.flyingCoins[i]!;
      item.life -= dt;
      if (item.life <= 0) this.flyingCoins.splice(i, 1);
    }

    for (let i = this.brokenHelms.length - 1; i >= 0; i--) {
      const item = this.brokenHelms[i]!;
      item.vy += 680 * dt;
      item.x += item.vx * dt;
      item.y += item.vy * dt;
      item.rot += item.vrot * dt;
      item.life -= dt;
      if (item.life <= 0) this.brokenHelms.splice(i, 1);
    }

    for (let i = this.burstPuffs.length - 1; i >= 0; i--) {
      const item = this.burstPuffs[i]!;
      item.life -= dt;
      if (item.life <= 0) this.burstPuffs.splice(i, 1);
    }

    for (let i = this.muzzleFlashes.length - 1; i >= 0; i--) {
      const item = this.muzzleFlashes[i]!;
      item.life -= dt;
      if (item.life <= 0) this.muzzleFlashes.splice(i, 1);
    }

    for (let i = this.sweeperDashes.length - 1; i >= 0; i--) {
      const item = this.sweeperDashes[i]!;
      item.x += item.speed * dt;
      item.life -= dt;
      if (item.life <= 0 || item.x > 1720) {
        this.sweeperDashes.splice(i, 1);
      }
    }
  }
}
