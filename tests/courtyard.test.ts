import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadBundledContent } from '@/content/registry';
import { BattleSession } from '@/app/battleSession';
import {
  compileWaveSchedule,
  computeWaveProgress,
  evaluateWaveProgress,
  WAVE_WARNING_LEAD_TICKS
} from '@/core/waveProgress';
import type { PvzRenderInput } from '@/render/pvzRenderer';
import { castPose, firstTip } from '@/render/firstCourtyard';
import { getShovelSlot, getCardSlotRect, pointInRect } from '@/render/viewport';
import { soilBeds } from '@/render/courtyardSoil';
import { BattleSound } from '@/render/battleSound';
import { CourtyardMusic } from '@/render/courtyardMusic';

describe('first courtyard', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('keeps the entire playable strip clear and joins closed rows into soil beds', () => {
    expect(soilBeds([2])).toEqual([{ top: 160, bottom: 424 }, { top: 556, bottom: 820 }]);
    expect(soilBeds([0, 1, 2, 3, 4])).toEqual([]);
    expect(soilBeds([0, 3, 4])).toEqual([{ top: 292, bottom: 556 }]);
  });

  it('moves the opening cue with the player and warns once for the final major wave', () => {
    const content = loadBundledContent();
    const level = content.levelById.get('level_01_test')!;
    const card = content.defenderCardById.get('oc_161:base')!;
    const scene: PvzRenderInput = {
      timeSec: 2, content, cards: [card], resource: 100, speedMultiplier: 1,
      selectedCardId: null, shovelActive: false, placedUnits: [], previewClones: [],
      hoverWorld: null, hoverGrid: null, waveProgress: 0, levelName: '庭院初巡'
    };
    expect(firstTip(scene)?.focus).toBe('slot');
    expect(firstTip({ ...scene, selectedCardId: card.cardId })?.focus).toBe('grass');
    expect(firstTip({ ...scene, cleared: true })).toBeNull();

    const preWarning = computeWaveProgress(level, 38 * 30, 'running');
    expect(firstTip({ ...scene, cleared: true, waveState: preWarning })).toBeNull();

    const warningState = computeWaveProgress(level, 40 * 30, 'running');
    expect(warningState.finalWaveWarning).toBe(true);
    expect(firstTip({ ...scene, cleared: true, waveState: warningState }))
      .toMatchObject({ focus: 'entry', urgent: true });

    // Once the final wave begins, warning clears and never repeats for later staggered spawns.
    const startedState = computeWaveProgress(level, 43 * 30, 'running');
    expect(startedState.finalWaveWarning).toBe(false);
    expect(startedState.finalWaveStarted).toBe(true);
    expect(firstTip({ ...scene, cleared: true, waveState: startedState })).toBeNull();
    const staggeredState = computeWaveProgress(level, 47 * 30, 'running');
    expect(staggeredState.finalWaveWarning).toBe(false);
    expect(staggeredState.finalWaveStarted).toBe(true);
    expect(firstTip({ ...scene, cleared: true, waveState: staggeredState })).toBeNull();
    expect(firstTip({ ...scene, cleared: true, waveState: warningState, status: 'won' })).toBeNull();

    // All 102 warning ticks keep the urgent cue visible even while holding a card, shovel, or feedback.
    const compiled = compileWaveSchedule(level);
    const startTick = 43 * 30 - WAVE_WARNING_LEAD_TICKS;
    expect(WAVE_WARNING_LEAD_TICKS).toBe(102);
    for (let tick = startTick; tick < 43 * 30; tick++) {
      const ws = evaluateWaveProgress(compiled, tick, 'running');
      expect(firstTip({ ...scene, waveState: ws, selectedCardId: card.cardId }))
        .toMatchObject({ text: '最后一波即将来袭！', urgent: true, focus: 'entry' });
      expect(firstTip({ ...scene, waveState: ws, shovelActive: true }))
        .toMatchObject({ text: '最后一波即将来袭！', urgent: true, focus: 'entry' });
      expect(firstTip({
        ...scene, waveState: ws, resource: 0, feedbackKind: 'insufficient', cleared: true
      })).toMatchObject({ text: '最后一波即将来袭！', urgent: true, focus: 'entry' });
      expect(firstTip({
        ...scene, waveState: ws, cooldownTicks: { [card.cardId]: 60 }, feedbackKind: 'cooldown'
      })).toMatchObject({ text: '最后一波即将来袭！', urgent: true, focus: 'entry' });
    }
    expect(firstTip({
      ...scene, waveState: evaluateWaveProgress(compiled, 43 * 30, 'running'), cleared: true
    })).toBeNull();
  });

  it('computes identical multi-flag progress for levels sharing major wave times regardless of enemy count', () => {
    const sparse = {
      waves: [
        { timeSec: 20, lane: 2, prototypeId: 'clone_161', majorWave: true },
        { timeSec: 50, lane: 2, prototypeId: 'clone_161', majorWave: true }
      ]
    };
    const dense = {
      waves: [
        { timeSec: 5, lane: 2, prototypeId: 'clone_161' },
        { timeSec: 12, lane: 2, prototypeId: 'clone_161' },
        { timeSec: 20, lane: 2, prototypeId: 'clone_161', majorWave: true },
        { timeSec: 22, lane: 2, prototypeId: 'clone_161' },
        { timeSec: 24, lane: 2, prototypeId: 'clone_161' },
        { timeSec: 36, lane: 2, prototypeId: 'clone_161' },
        { timeSec: 50, lane: 2, prototypeId: 'clone_161', majorWave: true },
        { timeSec: 52, lane: 2, prototypeId: 'clone_161' },
        { timeSec: 54, lane: 2, prototypeId: 'clone_161' },
        { timeSec: 56, lane: 2, prototypeId: 'clone_161' }
      ]
    };

    for (const tick of [0, 300, 520, 600, 1050, 1420, 1500, 1800]) {
      expect(computeWaveProgress(dense, tick, 'running'))
        .toEqual(computeWaveProgress(sparse, tick, 'running'));
    }

    const midApproaching = computeWaveProgress(dense, 18 * 30, 'running');
    expect(midApproaching.markers).toHaveLength(2);
    expect(midApproaching.approachingWave?.isFinal).toBe(false);
    expect(midApproaching.finalWaveWarning).toBe(false);
    expect(midApproaching.finalWaveStarted).toBe(false);

    const midReached = computeWaveProgress(dense, 20 * 30, 'running');
    expect(midReached.reachedCount).toBe(1);
    expect(midReached.finalWaveStarted).toBe(false);

    const finalHold = computeWaveProgress(dense, 60 * 30, 'running');
    expect(finalHold.reachedCount).toBe(2);
    expect(finalHold.finalWaveStarted).toBe(true);
    expect(finalHold.ratio).toBeLessThan(1);
    expect(computeWaveProgress(dense, 60 * 30, 'won').ratio).toBe(1);

    // Unmarked legacy levels keep smooth progress without fake flags.
    const legacy = {
      waves: [
        { timeSec: 10, lane: 2, prototypeId: 'clone_161' },
        { timeSec: 40, lane: 2, prototypeId: 'clone_161' }
      ]
    };
    expect(computeWaveProgress(legacy, 20 * 30, 'running').markers).toEqual([]);
    expect(computeWaveProgress(legacy, 20 * 30, 'running').ratio).toBeCloseTo(0.47, 5);
    expect(computeWaveProgress(legacy, 45 * 30, 'won').ratio).toBe(1);
  });

  it('times each cast against the simulation and keeps the compact controls separate', () => {
    expect(castPose(8, 1.7, false)).toBe('rest');
    expect(castPose(8, 1.7, true)).toBe('prepare');
    expect(castPose(51, 1.7, false)).toBe('release');
    expect(castPose(35, 1.7, true)).toBe('rest');
    const single = getShovelSlot(1);
    expect(single.x).toBeGreaterThan(getCardSlotRect(0).x + getCardSlotRect(0).w);
    expect(pointInRect({ x: 293, y: 60 }, single)).toBe(true);
    expect(pointInRect({ x: 293, y: 60 }, getShovelSlot(4))).toBe(false);
  });

  it('uses the same one-shot pickup for GP labels, flight and sound, respecting mute', () => {
    const session = new BattleSession(loadBundledContent(), 'level_01_test');
    session.startBattle();
    for (let t = 0; t <= 4200; t += 100) session.advanceFrame(t);
    const coin = session.currentSnapshot!.drops[0]!;
    expect(session.collectAt(coin.x, coin.y)).toBe('ok');
    expect(session.collectAt(coin.x, coin.y)).toBe('no-drop');
    const { events } = session.advanceFrame(4210);
    expect(events.map(e => e.type)).toEqual(['collect']);
    expect(session.effects.floatingTexts.map(e => e.text)).toEqual(['+25 GP']);
    expect(session.effects.flyingCoins).toHaveLength(1);
    expect(session.currentSnapshot?.resource).toBe(125);
    expect(session.advanceFrame(4220).events).toHaveLength(0);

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

  it('manages courtyard music mute, pause/resume, final-wave percussion and single-timer restart safely', () => {
    vi.useFakeTimers();
    const oscStarts = vi.fn();
    const bufferStarts = vi.fn();
    const makeParam = () => ({
      value: 1,
      cancelScheduledValues: vi.fn(),
      setValueAtTime: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
      exponentialRampToValueAtTime: vi.fn()
    });
    const musicGainParam = makeParam();
    const gainsCreated: Array<{ gain: ReturnType<typeof makeParam> }> = [];

    const mockContext = {
      state: 'running',
      currentTime: 0,
      sampleRate: 22050,
      createGain: vi.fn(() => {
        const node = { connect: vi.fn(), disconnect: vi.fn(), gain: gainsCreated.length === 0 ? musicGainParam : makeParam() };
        gainsCreated.push(node);
        return node;
      }),
      createOscillator: vi.fn(() => ({
        type: 'sine',
        connect: vi.fn(),
        frequency: makeParam(),
        start: oscStarts,
        stop: vi.fn()
      })),
      createBuffer: vi.fn(() => ({ getChannelData: () => new Float32Array(256) })),
      createBufferSource: vi.fn(() => ({
        buffer: null,
        connect: vi.fn(),
        start: bufferStarts,
        stop: vi.fn()
      }))
    };
    const mockBus = { connect: vi.fn(), gain: makeParam() };

    const music = new CourtyardMusic(() => ({
      context: mockContext as unknown as AudioContext,
      bus: mockBus as unknown as GainNode
    }));

    // Muted start stays completely silent with zero timer running.
    music.sync({ active: true, paused: false, muted: true, finalWave: false });
    expect(oscStarts).not.toHaveBeenCalled();
    expect(music.running).toBe(false);
    expect(musicGainParam.value).toBe(0);

    // Unmuting starts exactly one timer; repeated frame syncs never stack timers.
    music.sync({ active: true, paused: false, muted: false, finalWave: false });
    music.sync({ active: true, paused: false, muted: false, finalWave: false });
    expect(music.running).toBe(true);
    expect(vi.getTimerCount()).toBe(1);
    const afterBeat1 = oscStarts.mock.calls.length;
    expect(afterBeat1).toBeGreaterThan(0);

    // Pause fades out and halts scheduler; resume continues with a single timer.
    music.sync({ active: true, paused: true, muted: false, finalWave: false });
    expect(music.running).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    expect(musicGainParam.linearRampToValueAtTime).toHaveBeenCalledWith(0, expect.any(Number));
    vi.advanceTimersByTime(2000);
    expect(oscStarts).toHaveBeenCalledTimes(afterBeat1);

    // Final wave enables percussion (including shaker buffer hits on odd steps).
    music.sync({ active: true, paused: false, muted: false, finalWave: true });
    expect(music.running).toBe(true);
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(600);
    expect(bufferStarts).toHaveBeenCalled();

    // Stop / restart resets cleanly and never leaves stacked timers.
    music.stop();
    expect(music.running).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    expect(musicGainParam.value).toBe(0);
    music.sync({ active: true, paused: false, muted: false, finalWave: false });
    expect(vi.getTimerCount()).toBe(1);
    music.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('fades courtyard music in when audio output becomes ready after the first active frames', () => {
    vi.useFakeTimers();
    const oscStarts = vi.fn();
    const makeParam = () => ({
      value: 1,
      cancelScheduledValues: vi.fn(),
      setValueAtTime: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
      exponentialRampToValueAtTime: vi.fn()
    });
    const musicGainParam = makeParam();
    const mockContext = {
      state: 'suspended' as 'suspended' | 'running',
      currentTime: 0,
      sampleRate: 22050,
      createGain: vi.fn(() => ({ connect: vi.fn(), disconnect: vi.fn(), gain: musicGainParam })),
      createOscillator: vi.fn(() => ({
        type: 'sine',
        connect: vi.fn(),
        frequency: makeParam(),
        start: oscStarts,
        stop: vi.fn()
      }))
    };
    const mockBus = { connect: vi.fn(), gain: makeParam() };
    let ready = false;
    const music = new CourtyardMusic(() =>
      ready
        ? { context: mockContext as unknown as AudioContext, bus: mockBus as unknown as GainNode }
        : null
    );

    // Output missing on initial frame, then suspended on subsequent frames.
    music.sync({ active: true, paused: false, muted: false, finalWave: false });
    ready = true;
    music.sync({ active: true, paused: false, muted: false, finalWave: false });
    expect(oscStarts).not.toHaveBeenCalled();
    expect(music.running).toBe(false);

    // Direct transition to running (never muted) must still fade in to a non-zero target with one timer.
    mockContext.state = 'running';
    music.sync({ active: true, paused: false, muted: false, finalWave: false });
    music.sync({ active: true, paused: false, muted: false, finalWave: false });
    expect(music.running).toBe(true);
    expect(vi.getTimerCount()).toBe(1);
    expect(musicGainParam.linearRampToValueAtTime).toHaveBeenCalledWith(0.85, expect.any(Number));
    expect(oscStarts).toHaveBeenCalled();

    // Muting after startup immediately silences gain and clears the timer; unmuting fades back up.
    music.sync({ active: true, paused: false, muted: true, finalWave: false });
    expect(music.running).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    expect(musicGainParam.value).toBe(0);
    musicGainParam.linearRampToValueAtTime.mockClear();
    music.sync({ active: true, paused: false, muted: false, finalWave: false });
    expect(music.running).toBe(true);
    expect(vi.getTimerCount()).toBe(1);
    expect(musicGainParam.linearRampToValueAtTime).toHaveBeenCalledWith(0.85, expect.any(Number));

    // If audio temporarily suspends again and returns, it must fade back in without duplicate timers.
    mockContext.state = 'suspended';
    music.sync({ active: true, paused: false, muted: false, finalWave: false });
    expect(music.running).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    musicGainParam.linearRampToValueAtTime.mockClear();
    mockContext.state = 'running';
    music.sync({ active: true, paused: false, muted: false, finalWave: false });
    expect(music.running).toBe(true);
    expect(vi.getTimerCount()).toBe(1);
    expect(musicGainParam.linearRampToValueAtTime).toHaveBeenCalledWith(0.85, expect.any(Number));
    music.dispose();
  });
});
