export const LOGICAL_WIDTH = 1600;
export const LOGICAL_HEIGHT = 900;

export const FIXED_TICK_RATE = 30;
export const FIXED_DT_SEC = 1 / FIXED_TICK_RATE;

/** Always round periods up, except for multiplication noise at an exact tick. */
export function secondsToTicks(seconds: number): number {
  const value = seconds * FIXED_TICK_RATE;
  const nearest = Math.round(value);
  return nearest > 0 && Math.abs(value - nearest) <= value * Number.EPSILON
    ? nearest
    : Math.ceil(value);
}

export const DEFAULT_GRID_ROWS = 5;
export const DEFAULT_GRID_COLS = 9;

/** Shared world-space geometry. Screen transforms stay in render/. */
export const DEFAULT_GRID_LAYOUT = {
  originX: 250,
  originY: 160,
  cellWidth: 118,
  cellHeight: 132,
  rows: DEFAULT_GRID_ROWS,
  cols: DEFAULT_GRID_COLS
} as const;
