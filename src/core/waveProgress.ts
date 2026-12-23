import type { LevelConfig } from '../content/schemas';
import type { BattleStatus } from './battleTypes';
import { secondsToTicks } from './constants';

export const WAVE_WARNING_LEAD_SEC = 3.4;
export const WAVE_WARNING_LEAD_TICKS = secondsToTicks(WAVE_WARNING_LEAD_SEC);
const ACTIVE_FINAL_HOLD_RATIO = 0.94;

export interface WaveMarker {
  ratio: number;
  timeSec: number;
  atTick: number;
  isFinal: boolean;
}

export interface CompiledWaveSchedule {
  hasWaves: boolean;
  hasExplicitMajor: boolean;
  horizonTick: number;
  markers: readonly WaveMarker[];
  finalMarker: WaveMarker | null;
}

export interface WaveProgressState {
  ratio: number;
  markers: readonly WaveMarker[];
  reachedCount: number;
  approachingWave: WaveMarker | null;
  finalWaveWarning: boolean;
  finalWaveStarted: boolean;
}

/**
 * Pre-sorts and extracts major-wave markers once per level so per-frame
 * rendering and music updates never re-sort the spawn schedule.
 */
export function compileWaveSchedule(
  level: Pick<LevelConfig, 'waves'>
): CompiledWaveSchedule {
  if (!level.waves.length) {
    return {
      hasWaves: false,
      hasExplicitMajor: false,
      horizonTick: 0,
      markers: [],
      finalMarker: null
    };
  }

  const ordered = level.waves
    .map((wave) => ({
      timeSec: wave.timeSec,
      atTick: secondsToTicks(wave.timeSec),
      majorWave: wave.majorWave === true
    }))
    .sort((a, b) => a.atTick - b.atTick);

  const majorTicks: Array<{ timeSec: number; atTick: number }> = [];
  for (const wave of ordered) {
    if (!wave.majorWave) continue;
    const prev = majorTicks[majorTicks.length - 1];
    if (!prev || prev.atTick !== wave.atTick) {
      majorTicks.push({ timeSec: wave.timeSec, atTick: wave.atTick });
    }
  }

  const hasExplicitMajor = majorTicks.length > 0;
  const horizonTick = hasExplicitMajor
    ? majorTicks[majorTicks.length - 1]!.atTick
    : ordered[ordered.length - 1]!.atTick;

  const markers: WaveMarker[] = majorTicks.map((item, index) => ({
    timeSec: item.timeSec,
    atTick: item.atTick,
    isFinal: index === majorTicks.length - 1,
    ratio:
      horizonTick > 0
        ? Math.min(ACTIVE_FINAL_HOLD_RATIO, (item.atTick / horizonTick) * ACTIVE_FINAL_HOLD_RATIO)
        : ACTIVE_FINAL_HOLD_RATIO
  }));

  return {
    hasWaves: true,
    hasExplicitMajor,
    horizonTick,
    markers,
    finalMarker: markers.length > 0 ? markers[markers.length - 1]! : null
  };
}

/**
 * Pure schedule-based progress shared by the progress bar, wave warning banner
 * and courtyard music. Completely independent of enemy count, damage, or kills.
 */
export function evaluateWaveProgress(
  schedule: CompiledWaveSchedule,
  tick: number,
  status: BattleStatus = 'running'
): WaveProgressState {
  if (!schedule.hasWaves) {
    const won = status === 'won';
    return {
      ratio: won ? 1 : 0,
      markers: [],
      reachedCount: 0,
      approachingWave: null,
      finalWaveWarning: false,
      finalWaveStarted: won
    };
  }

  const safeTick = Math.max(0, tick);
  let ratio: number;
  if (status === 'won') {
    ratio = 1;
  } else if (schedule.horizonTick <= 0 || safeTick >= schedule.horizonTick) {
    ratio = ACTIVE_FINAL_HOLD_RATIO;
  } else {
    ratio = (safeTick / schedule.horizonTick) * ACTIVE_FINAL_HOLD_RATIO;
  }

  let reachedCount = 0;
  let approachingWave: WaveMarker | null = null;
  for (const marker of schedule.markers) {
    if (safeTick >= marker.atTick) {
      reachedCount++;
    } else if (
      !approachingWave &&
      status !== 'won' &&
      status !== 'lost' &&
      marker.atTick - safeTick <= WAVE_WARNING_LEAD_TICKS
    ) {
      approachingWave = marker;
    }
  }

  const finalMarker = schedule.finalMarker;
  const finalWaveWarning = Boolean(
    finalMarker &&
      status !== 'won' &&
      status !== 'lost' &&
      safeTick < finalMarker.atTick &&
      finalMarker.atTick - safeTick <= WAVE_WARNING_LEAD_TICKS
  );
  const finalWaveStarted = schedule.hasExplicitMajor
    ? Boolean(finalMarker && safeTick >= finalMarker.atTick)
    : safeTick >= schedule.horizonTick;

  return {
    ratio,
    markers: schedule.markers,
    reachedCount,
    approachingWave,
    finalWaveWarning,
    finalWaveStarted
  };
}

export function computeWaveProgress(
  level: Pick<LevelConfig, 'waves'>,
  tick: number,
  status: BattleStatus = 'running'
): WaveProgressState {
  return evaluateWaveProgress(compileWaveSchedule(level), tick, status);
}
