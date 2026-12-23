import type { BattleEvent } from '@/core/battleTypes';

// Short, quiet cues synthesized locally. Resolve audio only from a player gesture.
export class BattleSound {
  private context?: AudioContext;
  private bus?: GainNode;

  enable(): void {
    if (!this.context && typeof AudioContext !== 'undefined') {
      try {
        this.context = new AudioContext();
        this.bus = this.context.createGain();
        this.bus.connect(this.context.destination);
      } catch {
        // An unavailable audio device should never prevent a battle from starting.
        return;
      }
    }
    if (this.context?.state === 'suspended') void this.context.resume().catch(() => {});
  }

  getOutput(): { context: AudioContext; bus: GainNode } | null {
    if (!this.context || !this.bus) return null;
    return { context: this.context, bus: this.bus };
  }

  play(events: readonly BattleEvent[], muted: boolean): void {
    const context = this.context;
    const bus = this.bus;
    if (!context || !bus || context.state !== 'running') return;
    if (bus.gain.value !== (muted ? 0 : 1)) bus.gain.value = muted ? 0 : 1;
    if (muted || !events.length) return;
    const tone = (from: number, to: number, duration: number, volume: number, delay = 0) => {
      const at = context.currentTime + delay;
      const wave = context.createOscillator();
      const level = context.createGain();
      wave.frequency.setValueAtTime(from, at);
      wave.frequency.exponentialRampToValueAtTime(to, at + duration);
      level.gain.setValueAtTime(0, at);
      level.gain.linearRampToValueAtTime(volume, at + 0.005);
      level.gain.exponentialRampToValueAtTime(0.0001, at + duration);
      wave.connect(level);
      level.connect(bus);
      wave.start(at);
      wave.stop(at + duration);
    };

    // Simultaneous hits or pickups should sound like a single accent.
    const heard = new Set<BattleEvent['type']>();
    for (const event of events) {
      if (heard.has(event.type)) continue;
      heard.add(event.type);
      switch (event.type) {
        case 'collect':
          tone(1046, 1046, 0.16, 0.045);
          tone(1568, 1568, 0.28, 0.035, 0.06);
          tone(3140, 3120, 0.09, 0.012, 0.06);
          break;
        case 'deploy':
          tone(245, 98, 0.18, 0.085);
          tone(523, 784, 0.21, 0.035, 0.045);
          break;
        case 'shoot':
          tone(880, 370, 0.12, 0.018);
          break;
        case 'hit':
          tone(190, 62, 0.12, 0.065);
          if (event.side === 'clone') tone(1760, 1350, 0.08, 0.017);
          break;
        case 'end': {
          const notes = event.result === 'won' ? [392, 494, 587, 784] : [330, 294, 196];
          notes.forEach((note, i) => tone(note, note, 0.5, 0.045, i * 0.13));
          break;
        }
      }
    }
  }
}
