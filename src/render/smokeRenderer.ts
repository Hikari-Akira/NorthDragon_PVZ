import type { ContentBundle, DefenderCardEntry } from '@/content/registry';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '@/core/constants';
import { AssetImageCache } from './imageCache';
import {
  DEFAULT_GRID_LAYOUT,
  type GridCoord,
  type WorldPoint
} from './viewport';

export interface SmokeRenderInput {
  timeSec: number;
  content: ContentBundle;
  hoverWorld: WorldPoint | null;
  hoverGrid: GridCoord | null;
  lastClickedGrid: GridCoord | null;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function drawUnitPreview(
  ctx: CanvasRenderingContext2D,
  card: DefenderCardEntry,
  col: number,
  row: number,
  timeSec: number,
  imageCache: AssetImageCache
): void {
  const { originX, originY, cellWidth, cellHeight } = DEFAULT_GRID_LAYOUT;
  const cx = originX + col * cellWidth + cellWidth / 2;
  const cy = originY + row * cellHeight + cellHeight / 2;

  const breath = Math.sin(timeSec * 3.2 + col) * 0.04;
  const scaleX = 1 - breath * 0.5;
  const scaleY = 1 + breath;

  const assetState = imageCache.get(card.oc.artwork);

  ctx.save();
  ctx.translate(cx, cy + 36);
  ctx.scale(scaleX, scaleY);
  ctx.translate(0, -36);

  if (assetState.status === 'loaded') {
    const size = 86;
    ctx.drawImage(assetState.image, -size / 2, -size / 2, size, size);
  } else {
    // Missing artwork fallback card
    const w = 88;
    const h = 88;
    drawRoundedRect(ctx, -w / 2, -h / 2, w, h, 14);
    ctx.fillStyle = card.oc.themeColor;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#f8fafc';
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 13px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(card.oc.name.slice(0, 6), 0, -8);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
    ctx.font = '11px "Microsoft YaHei", sans-serif';
    ctx.fillText(
      assetState.status === 'missing' ? '[缺图占位]' : '[加载中]',
      0,
      14
    );
  }

  ctx.restore();

  // HP bar + status tag below unit
  const barW = 76;
  const barH = 7;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
  ctx.fillRect(cx - barW / 2, cy + 44, barW, barH);
  ctx.fillStyle = '#22c55e';
  ctx.fillRect(cx - barW / 2 + 1, cy + 45, barW - 2, barH - 2);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '12px "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  const statusTag =
    assetState.status === 'loaded' ? '真图加载 OK' : '占位兜底 OK';
  ctx.fillText(`${card.oc.name} (${statusTag})`, cx, cy - 50);
}

export class SmokeRenderer {
  private readonly imageCache = new AssetImageCache();

  render(
    ctx: CanvasRenderingContext2D,
    dpr: number,
    input: SmokeRenderInput
  ): void {
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Background
    const bgGrad = ctx.createLinearGradient(0, 0, 0, LOGICAL_HEIGHT);
    bgGrad.addColorStop(0, '#0f172a');
    bgGrad.addColorStop(1, '#1e293b');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Header title inside logical 1600x900 canvas
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 28px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('北地之龙 · OC 同人防线 — Phase 0A 底座验收画布 (1600×900)', 48, 56);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '16px "Microsoft YaHei", sans-serif';
    ctx.fillText(
      `已加载 OC: ${input.content.ocs.length} | 守方形态: ${input.content.defenderCards.length} | 装备: ${input.content.equipmentById.size} | 关卡: ${input.content.levels.length}`,
      48,
      90
    );

    // 5x9 Grid
    const { originX, originY, cellWidth, cellHeight, rows, cols } =
      DEFAULT_GRID_LAYOUT;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = originX + c * cellWidth;
        const y = originY + r * cellHeight;
        const isEven = (r + c) % 2 === 0;
        ctx.fillStyle = isEven
          ? 'rgba(51, 65, 85, 0.55)'
          : 'rgba(30, 41, 59, 0.65)';
        ctx.fillRect(x, y, cellWidth - 4, cellHeight - 4);

        if (
          input.hoverGrid &&
          input.hoverGrid.row === r &&
          input.hoverGrid.col === c
        ) {
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 3;
          ctx.strokeRect(x + 1.5, y + 1.5, cellWidth - 7, cellHeight - 7);
        }

        if (
          input.lastClickedGrid &&
          input.lastClickedGrid.row === r &&
          input.lastClickedGrid.col === c
        ) {
          ctx.strokeStyle = '#facc15';
          ctx.lineWidth = 3;
          ctx.strokeRect(x + 5, y + 5, cellWidth - 14, cellHeight - 14);
        }
      }
    }

    // Draw the two verification OCs side by side on row 2
    const card0 = input.content.defenderCards[0];
    const card1 = input.content.defenderCards[1];
    if (card0) {
      drawUnitPreview(ctx, card0, 1, 2, input.timeSec, this.imageCache);
    }
    if (card1) {
      drawUnitPreview(ctx, card1, 3, 2, input.timeSec, this.imageCache);
    }

    // Coordinate readout footer
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '15px "Microsoft YaHei", monospace';
    const worldText = input.hoverWorld
      ? `逻辑坐标 (${Math.round(input.hoverWorld.x)}, ${Math.round(input.hoverWorld.y)})`
      : '逻辑坐标 (画布外)';
    const gridText = input.hoverGrid
      ? `悬停格子 [${input.hoverGrid.row}, ${input.hoverGrid.col}]`
      : '悬停格子 [--]';
    const clickText = input.lastClickedGrid
      ? `上次点击 [${input.lastClickedGrid.row}, ${input.lastClickedGrid.col}]`
      : '点击任意格子验证坐标精度';
    ctx.fillText(
      `DPR: ${dpr.toFixed(2)} | ${worldText} | ${gridText} | ${clickText}`,
      48,
      LOGICAL_HEIGHT - 36
    );

    ctx.restore();
  }
}
