export interface MusicOutput {
  context: AudioContext;
  bus: GainNode;
}

export interface CourtyardMusicState {
  active: boolean;
  paused: boolean;
  muted: boolean;
  finalWave: boolean;
}

const BPM = 108;
const STEP_MS = Math.round((60 / BPM / 2) * 1000); // Eighth-note grid (~278ms)
const TOTAL_STEPS = 64; // 8 bars of 4/4 in eighth notes (~17.8s loop)
const MUSIC_GAIN = 0.85;

// Original D major / B minor sunlit courtyard progression (MIDI note numbers).
const PLUCK_PATTERN: readonly (number | null)[] = [
  // Bar 0 (D)
  62, 66, 69, 74, 69, 66, 64, 69,
  // Bar 1 (Bm)
  59, 62, 66, 71, 66, 62, 69, 66,
  // Bar 2 (G)
  55, 59, 62, 67, 69, 62, 59, 62,
  // Bar 3 (A)
  57, 61, 64, 69, 71, 69, 64, 61,
  // Bar 4 (Bm - B section lift)
  59, 62, 66, 71, 73, 71, 66, 62,
  // Bar 5 (F#m)
  54, 57, 61, 66, 69, 66, 61, 57,
  // Bar 6 (G)
  55, 59, 62, 67, 71, 67, 62, 59,
  // Bar 7 (A7 -> D)
  57, 61, 64, 67, 69, 64, 61, 57
];

const WOOD_BASS_BY_BAR: readonly number[] = [50, 47, 43, 45, 47, 42, 43, 45];

const BELL_ACCENTS: ReadonlyMap<number, number> = new Map([
  [8, 81],   // A5
  [12, 78],  // F#5
  [24, 76],  // E5
  [28, 73],  // C#5
  [32, 86],  // D6
  [40, 85],  // C#6
  [44, 81],  // A5
  [56, 83],  // B5
  [60, 81]   // A5
]);

function midiToHz(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

/**
 * Original procedural background loop for the first courtyard level.
 * Reuses BattleSound's AudioContext and master bus, runs purely on wall time
 * (independent of battle speed), and guarantees a single active scheduler timer.
 */
export class CourtyardMusic {
  private context: AudioContext | null = null;
  private bus: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private timerId: ReturnType<typeof setTimeout> | null = null;
  private step = 0;
  private isActive = false;
  private isPaused = false;
  private isMuted = false;
  private isGainActive = false;
  private isFinalWave = false;

  constructor(private readonly getOutput: () => MusicOutput | null) {}

  get active(): boolean {
    return this.isActive;
  }

  get running(): boolean {
    return this.timerId !== null;
  }

  sync(state: CourtyardMusicState): void {
    this.isFinalWave = state.finalWave;
    const prevMuted = this.isMuted;
    this.isMuted = state.muted;

    if (!state.active) {
      this.stop();
      return;
    }

    const wasActive = this.isActive;
    const wasPaused = this.isPaused;
    this.isActive = true;
    this.isPaused = state.paused;

    const output = this.getOutput();
    if (!output || output.context.state !== 'running') {
      this.isGainActive = false;
      this.clearTimer();
      return;
    }

    this.ensureNodes(output);

    if (state.muted) {
      this.isGainActive = false;
      this.setGainImmediate(0);
      this.clearTimer();
      return;
    }

    if (state.paused) {
      if (!wasPaused || !wasActive || prevMuted || this.isGainActive) {
        this.fadeGainTo(0, 0.16);
      }
      this.isGainActive = false;
      this.clearTimer();
      return;
    }

    if (!this.isGainActive) {
      this.fadeGainTo(MUSIC_GAIN, prevMuted ? 0.06 : 0.22);
      this.isGainActive = true;
    }

    if (this.timerId === null) {
      this.tickStep();
    }
  }

  stop(): void {
    this.isActive = false;
    this.isPaused = false;
    this.isGainActive = false;
    this.step = 0;
    this.clearTimer();
    this.setGainImmediate(0);
  }

  dispose(): void {
    this.stop();
    if (this.musicGain) {
      this.musicGain.disconnect?.();
      this.musicGain = null;
    }
    this.context = null;
    this.bus = null;
    this.noiseBuffer = null;
  }

  private clearTimer(): void {
    if (this.timerId !== null) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }
  }

  private ensureNodes(output: MusicOutput): void {
    if (this.context === output.context && this.bus === output.bus && this.musicGain) {
      return;
    }
    if (this.musicGain) {
      this.musicGain.disconnect?.();
    }
    this.context = output.context;
    this.bus = output.bus;
    const gain = output.context.createGain();
    gain.gain.value = 0;
    gain.connect(output.bus);
    this.musicGain = gain;
    this.isGainActive = false;
    this.noiseBuffer = this.buildNoiseBuffer(output.context);
  }

  private buildNoiseBuffer(ctx: AudioContext): AudioBuffer | null {
    if (typeof ctx.createBuffer !== 'function') return null;
    try {
      const length = Math.max(1, Math.floor(ctx.sampleRate * 0.045));
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      // Deterministic tiny LFSR texture so no Math.random is needed.
      let seed = 0x9e3779b9;
      for (let i = 0; i < length; i++) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        data[i] = ((seed / 0xffffffff) * 2 - 1) * (1 - i / length);
      }
      return buffer;
    } catch {
      return null;
    }
  }

  private setGainImmediate(target: number): void {
    if (!this.context || !this.musicGain) return;
    const now = this.context.currentTime;
    const param = this.musicGain.gain;
    param.cancelScheduledValues?.(now);
    param.setValueAtTime?.(target, now);
    param.value = target;
  }

  private fadeGainTo(target: number, durationSec: number): void {
    if (!this.context || !this.musicGain) return;
    const now = this.context.currentTime;
    const param = this.musicGain.gain;
    param.cancelScheduledValues?.(now);
    param.setValueAtTime?.(param.value, now);
    if (typeof param.linearRampToValueAtTime === 'function') {
      param.linearRampToValueAtTime(target, now + durationSec);
    } else {
      param.value = target;
    }
  }

  private tickStep(): void {
    if (!this.isActive || this.isPaused || this.isMuted) {
      this.clearTimer();
      return;
    }
    const output = this.getOutput();
    if (!output || output.context.state !== 'running') {
      this.clearTimer();
      return;
    }
    this.ensureNodes(output);
    this.playStep(output.context, this.musicGain!, this.step);
    this.step = (this.step + 1) % TOTAL_STEPS;

    this.clearTimer();
    this.timerId = setTimeout(() => {
      this.timerId = null;
      this.tickStep();
    }, STEP_MS);
  }

  private playStep(ctx: AudioContext, dest: GainNode, step: number): void {
    const at = ctx.currentTime + 0.015;
    const bar = Math.floor(step / 8);
    const beatInBar = step % 8;

    // 1. Light plucked string arpeggio
    const pluckMidi = PLUCK_PATTERN[step];
    if (pluckMidi !== null && pluckMidi !== undefined) {
      this.tone(ctx, dest, 'triangle', midiToHz(pluckMidi), midiToHz(pluckMidi), at, 0.34, 0.026);
    }

    // 2. Warm woody bass / marimba short notes on beats 1 & 3 (plus soft bar turnaround)
    const bassMidi = WOOD_BASS_BY_BAR[bar];
    if (bassMidi !== undefined) {
      if (beatInBar === 0) {
        const hz = midiToHz(bassMidi);
        this.tone(ctx, dest, 'sine', hz * 1.02, hz, at, 0.24, 0.036);
      } else if (beatInBar === 4) {
        const hz = midiToHz(bassMidi + 7);
        this.tone(ctx, dest, 'sine', hz * 1.015, hz, at, 0.19, 0.024);
      } else if ((bar === 3 || bar === 7) && beatInBar === 6) {
        const hz = midiToHz(bassMidi + 12);
        this.tone(ctx, dest, 'sine', hz, hz * 0.995, at, 0.16, 0.018);
      }
    }

    // 3. Sparse glockenspiel sparkles
    const bellMidi = BELL_ACCENTS.get(step);
    if (bellMidi !== undefined) {
      const hz = midiToHz(bellMidi);
      this.tone(ctx, dest, 'sine', hz, hz, at, 0.52, 0.016);
    }

    // 4. Final-wave light percussion (wooden drum, woodblock tick, gentle shaker)
    if (this.isFinalWave) {
      if (beatInBar === 0 || beatInBar === 4) {
        this.tone(ctx, dest, 'sine', 132, 62, at, 0.12, 0.044);
      }
      if (beatInBar === 6) {
        this.tone(ctx, dest, 'triangle', 680, 420, at, 0.055, 0.018);
      }
      if (beatInBar % 2 === 1 && this.noiseBuffer && typeof ctx.createBufferSource === 'function') {
        this.shaker(ctx, dest, at);
      }
    }
  }

  private tone(
    ctx: AudioContext,
    dest: GainNode,
    type: OscillatorType,
    fromHz: number,
    toHz: number,
    at: number,
    durationSec: number,
    volume: number
  ): void {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(fromHz, at);
    if (fromHz !== toHz) {
      osc.frequency.exponentialRampToValueAtTime(toHz, at + durationSec);
    }
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(volume, at + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, at + durationSec);
    osc.connect(env);
    env.connect(dest);
    osc.start(at);
    osc.stop(at + durationSec + 0.01);
  }

  private shaker(ctx: AudioContext, dest: GainNode, at: number): void {
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(0.012, at + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, at + 0.045);
    src.connect(env);
    env.connect(dest);
    src.start(at);
    src.stop(at + 0.05);
  }
}
