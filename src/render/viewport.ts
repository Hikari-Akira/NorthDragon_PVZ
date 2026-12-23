import { DEFAULT_GRID_LAYOUT, LOGICAL_HEIGHT, LOGICAL_WIDTH } from '@/core/constants';

export { DEFAULT_GRID_LAYOUT };

export interface GridLayout {
  originX: number;
  originY: number;
  cellWidth: number;
  cellHeight: number;
  rows: number;
  cols: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const HUD_LAYOUT = {
  seedBank: { x: 24, y: 12, w: 856, h: 114 } satisfies Rect,
  gpCounter: { x: 34, y: 20, w: 104, h: 98 } satisfies Rect,
  cardSlotCount: 8,
  cardStartX: 148,
  cardY: 20,
  cardWidth: 80,
  cardHeight: 98,
  cardGap: 7,
  shovelSlot: { x: 890, y: 16, w: 96, h: 104 } satisfies Rect,
  pauseButton: { x: 1184, y: 18, w: 118, h: 48 } satisfies Rect,
  speedButton: { x: 1316, y: 18, w: 120, h: 48 } satisfies Rect,
  menuButton: { x: 1450, y: 18, w: 126, h: 48 } satisfies Rect
} as const;

// Drawing and picking share the same slot, including on the compact single-card tray.
export function getShovelSlot(cardCount: number): Rect {
  return cardCount === 1 ? { ...HUD_LAYOUT.shovelSlot, x: 250 } : HUD_LAYOUT.shovelSlot;
}

export function getCardSlotRect(index: number): Rect {
  return {
    x: HUD_LAYOUT.cardStartX + index * (HUD_LAYOUT.cardWidth + HUD_LAYOUT.cardGap),
    y: HUD_LAYOUT.cardY,
    w: HUD_LAYOUT.cardWidth,
    h: HUD_LAYOUT.cardHeight
  };
}

export function pointInRect(point: WorldPoint, rect: Rect): boolean {
  return (
    point.x >= rect.x &&
    point.x <= rect.x + rect.w &&
    point.y >= rect.y &&
    point.y <= rect.y + rect.h
  );
}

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

export type CardHoverPreviewMode =
  | 'none'
  | 'grid-ghost'
  | 'grid-blocked'
  | 'cursor-held';

export function resolveCardPreviewMode(options: {
  selectedCardId: string | null;
  shovelActive: boolean;
  hoverWorld: WorldPoint | null;
  hoverGrid: GridCoord | null;
  isOccupied: boolean;
}): CardHoverPreviewMode {
  const { selectedCardId, shovelActive, hoverWorld, hoverGrid, isOccupied } =
    options;
  if (shovelActive || !selectedCardId || !hoverWorld) {
    return 'none';
  }
  if (hoverGrid) {
    return isOccupied ? 'grid-blocked' : 'grid-ghost';
  }
  return 'cursor-held';
}
