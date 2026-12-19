import type { Battle } from '@/core/battle';
import { FIXED_TICK_RATE } from '@/core/constants';

const UNITS_PER_TICK = 1_000_000;
// OS stalls and dragging a window can suspend rAF without firing blur.
const MAX_FRAME_UNITS = FIXED_TICK_RATE * UNITS_PER_TICK / 4;

/** One clock per battle. Give it frame timestamps in ms, including paused frames. */
export class BattleClock {
  private lastTime: number | null = null;
  private remainder = 0;

  constructor(private readonly battle: Battle) {}

  // On blur/pause/resume, discard the wall-clock gap but retain the fraction of a tick.
  resetTime(): void {
    this.lastTime = null;
  }

  frame(nowMs: number, speed: 1 | 2): void {
    if (!Number.isFinite(nowMs)) return;
    if (this.battle.status !== 'running') {
      this.resetTime();
      return;
    }
    // Quantize absolute timestamps before subtracting. Summing floating frame
    // deltas at e.g. 24 fps can otherwise leave tick 30 just shy of one second.
    const now = Math.round(nowMs * FIXED_TICK_RATE * UNITS_PER_TICK / 1000);
    if (this.lastTime !== null) {
      if (now <= this.lastTime) return;
      this.remainder += Math.min(now - this.lastTime, MAX_FRAME_UNITS) * speed;
      while (this.remainder >= UNITS_PER_TICK && this.battle.status === 'running') {
        this.remainder -= UNITS_PER_TICK;
        this.battle.step();
      }
    }
    this.lastTime = now;
  }
}
