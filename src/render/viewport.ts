import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '@/core/constants';

export interface GridLayout {
  originX: number;
  originY: number;
  cellWidth: number;
  cellHeight: number;
  rows: number;
  cols: number;
}

export const DEFAULT_GRID_LAYOUT: GridLayout = {
  originX: 250,
  originY: 165,
  cellWidth: 122,
  cellHeight: 122,
  rows: 5,
  cols: 9
};

export interface WorldPoint {
  x: number;
  y: number;
}

export interface GridCoord {
  row: number;
  col: number;
}

export function resizeCanvasToLogicalViewport(
  canvas: HTMLCanvasElement,
  container: HTMLElement
): number {
  const rect = container.getBoundingClientRect();
  const availW = Math.max(320, rect.width);
  const availH = Math.max(180, rect.height);
  const targetRatio = LOGICAL_WIDTH / LOGICAL_HEIGHT;

  let cssW = availW;
  let cssH = cssW / targetRatio;
  if (cssH > availH) {
    cssH = availH;
    cssW = cssH * targetRatio;
  }

  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  canvas.style.width = `${Math.floor(cssW)}px`;
  canvas.style.height = `${Math.floor(cssH)}px`;
  canvas.width = Math.round(LOGICAL_WIDTH * dpr);
  canvas.height = Math.round(LOGICAL_HEIGHT * dpr);
  return dpr;
}

export function clientToWorld(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number
): WorldPoint | null {
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) {
    return null;
  }
  const x = ((clientX - rect.left) / rect.width) * LOGICAL_WIDTH;
  const y = ((clientY - rect.top) / rect.height) * LOGICAL_HEIGHT;
  if (x < 0 || y < 0 || x > LOGICAL_WIDTH || y > LOGICAL_HEIGHT) {
    return null;
  }
  return { x, y };
}

export function worldToGrid(
  point: WorldPoint,
  layout: GridLayout = DEFAULT_GRID_LAYOUT
): GridCoord | null {
  const relX = point.x - layout.originX;
  const relY = point.y - layout.originY;
  if (relX < 0 || relY < 0) {
    return null;
  }
  const col = Math.floor(relX / layout.cellWidth);
  const row = Math.floor(relY / layout.cellHeight);
  if (row < 0 || row >= layout.rows || col < 0 || col >= layout.cols) {
    return null;
  }
  return { row, col };
}
