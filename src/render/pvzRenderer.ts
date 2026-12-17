import type {
  ClonePrototypeEntry,
  ContentBundle,
  DefenderCardEntry
} from '@/content/registry';
import type { EquipmentConfig } from '@/content/schemas';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '@/core/constants';
import { AssetImageCache } from './imageCache';
import {
  DEFAULT_GRID_LAYOUT,
  HUD_LAYOUT,
  getCardSlotRect,
  pointInRect,
  resolveCardPreviewMode,
  type CardHoverPreviewMode,
  type GridCoord,
  type Rect,
  type WorldPoint
} from './viewport';

export interface PlacedPreviewUnit {
  row: number;
  col: number;
  card: DefenderCardEntry;
}

export interface ClonePreviewUnit {
  row: number;
  worldX: number;
  prototypeEntry: ClonePrototypeEntry;
  equipment?: EquipmentConfig;
}

export interface PvzRenderInput {
  timeSec: number;
  content: ContentBundle;
  resource: number;
  speedMultiplier: 1 | 2;
  selectedCardId: string | null;
  shovelActive: boolean;
  placedUnits: readonly PlacedPreviewUnit[];
  previewClones: readonly ClonePreviewUnit[];
  hoverWorld: WorldPoint | null;
  hoverGrid: GridCoord | null;
  waveProgress: number;
  levelName: string;
  showDebugGrid?: boolean;
  insufficientCardId?: string | null;
  insufficientPulse?: number;
}

const ASSET_PATHS = {
  courtyardBg: './assets/backgrounds/courtyard-ground.png',
  woodTile: './assets/ui/wood_panel_tile.png',
  parchmentTile: './assets/ui/parchment_tile.png',
  sunOrb: './assets/ui/sun_orb.png',
  shovel: './assets/ui/shovel.png',
  laneSweeper: './assets/ui/lane_sweeper.png',
  waveFlag: './assets/ui/wave_flag.png'
} as const;

const INK_BROWN = '#3b210b';

function fillRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}

function strokeRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.stroke();
}

export class PvzRenderer {
  private readonly imageCache = new AssetImageCache();
  private readonly patternCache = new Map<string, CanvasPattern | null>();

  private getTiledPattern(
    ctx: CanvasRenderingContext2D,
    assetPath: string
  ): CanvasPattern | null {
    const cached = this.patternCache.get(assetPath);
    if (cached !== undefined) {
      return cached;
    }
    const state = this.imageCache.get(assetPath);
    if (state.status !== 'loaded') {
      return null;
    }
    const pattern = ctx.createPattern(state.image, 'repeat');
    this.patternCache.set(assetPath, pattern);
    return pattern;
  }

  private drawWoodPlaque(
    ctx: CanvasRenderingContext2D,
    rect: Rect,
    radius: number,
    options: { hovered?: boolean; active?: boolean } = {}
  ): void {
    const { hovered = false, active = false } = options;

    // Soft drop shadow
    ctx.fillStyle = 'rgba(20, 12, 5, 0.34)';
    fillRoundedRect(ctx, rect.x + 2, rect.y + 4, rect.w, rect.h, radius);

    const woodPattern = this.getTiledPattern(ctx, ASSET_PATHS.woodTile);
    if (woodPattern) {
      ctx.fillStyle = woodPattern;
    } else {
      ctx.fillStyle = '#8b572a';
    }
    fillRoundedRect(ctx, rect.x, rect.y, rect.w, rect.h, radius);

    if (active) {
      ctx.fillStyle = 'rgba(253, 224, 71, 0.22)';
      fillRoundedRect(ctx, rect.x, rect.y, rect.w, rect.h, radius);
    } else if (hovered) {
      ctx.fillStyle = 'rgba(255, 245, 200, 0.14)';
      fillRoundedRect(ctx, rect.x, rect.y, rect.w, rect.h, radius);
    }

    // Top inner bevel highlight & bottom inner shadow
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255, 228, 180, 0.34)';
    strokeRoundedRect(
      ctx,
      rect.x + 3,
      rect.y + 3,
      rect.w - 6,
      rect.h - 6,
      Math.max(4, radius - 2)
    );

    // Ink outline
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = active ? '#facc15' : INK_BROWN;
    strokeRoundedRect(ctx, rect.x, rect.y, rect.w, rect.h, radius);
  }

  private drawParchmentRect(
    ctx: CanvasRenderingContext2D,
    rect: Rect,
    radius: number,
    dimmed = false
  ): void {
    const parchPattern = this.getTiledPattern(ctx, ASSET_PATHS.parchmentTile);
    ctx.fillStyle = parchPattern ?? '#f3e5c0';
    fillRoundedRect(ctx, rect.x, rect.y, rect.w, rect.h, radius);

    if (dimmed) {
      ctx.fillStyle = 'rgba(34, 28, 22, 0.38)';
      fillRoundedRect(ctx, rect.x, rect.y, rect.w, rect.h, radius);
    }
  }

  private getCardPreviewMode(input: PvzRenderInput): CardHoverPreviewMode {
    const isOccupied = input.hoverGrid
      ? input.placedUnits.some(
          (u) =>
            u.row === input.hoverGrid?.row && u.col === input.hoverGrid?.col
        )
      : false;
    return resolveCardPreviewMode({
      selectedCardId: input.selectedCardId,
      shovelActive: input.shovelActive,
      hoverWorld: input.hoverWorld,
      hoverGrid: input.hoverGrid,
      isOccupied
    });
  }

  render(
    ctx: CanvasRenderingContext2D,
    dpr: number,
    input: PvzRenderInput
  ): void {
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const previewMode = this.getCardPreviewMode(input);

    this.drawCourtyardBackground(ctx);
    if (input.showDebugGrid) {
      this.drawDebugGridOverlay(ctx);
    }
    this.drawTileHighlights(ctx, input, previewMode);
    this.drawLaneSweepers(ctx);
    this.drawDefendersAndGhost(ctx, input, previewMode);
    this.drawClones(ctx, input);
    this.drawSeedBankHud(ctx, input);
    this.drawTopRightButtons(ctx, input);
    this.drawWaveProgressBar(ctx, input);
    this.drawHeldCursorItem(ctx, input, previewMode);

    ctx.restore();
  }

  private drawDebugGridOverlay(ctx: CanvasRenderingContext2D): void {
    const { originX, originY, cellWidth, cellHeight, rows, cols } =
      DEFAULT_GRID_LAYOUT;
    ctx.save();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.85)';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = originX + c * cellWidth;
        const y = originY + r * cellHeight;
        ctx.strokeRect(x, y, cellWidth, cellHeight);
        ctx.fillStyle = 'rgba(20, 20, 20, 0.68)';
        ctx.fillRect(x + 3, y + 3, 38, 15);
        ctx.fillStyle = '#fef08a';
        ctx.fillText(`[${r},${c}]`, x + 5, y + 4);
      }
    }
    ctx.restore();
  }

  private drawCourtyardBackground(ctx: CanvasRenderingContext2D): void {
    const bgState = this.imageCache.get(ASSET_PATHS.courtyardBg);
    if (bgState.status === 'loaded') {
      ctx.drawImage(bgState.image, 0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
      return;
    }

    // Minimal clean fallback while image loads or if missing
    ctx.fillStyle = '#6db340';
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  }

  private drawTileHighlights(
    ctx: CanvasRenderingContext2D,
    input: PvzRenderInput,
    previewMode: CardHoverPreviewMode
  ): void {
    if (!input.hoverGrid) return;
    const { originX, originY, cellWidth, cellHeight } = DEFAULT_GRID_LAYOUT;
    const { row, col } = input.hoverGrid;
    const x = originX + col * cellWidth;
    const y = originY + row * cellHeight;
    const occupied = input.placedUnits.some(
      (u) => u.row === row && u.col === col
    );

    if (previewMode === 'grid-ghost') {
      ctx.fillStyle = 'rgba(255, 250, 190, 0.22)';
      fillRoundedRect(ctx, x + 4, y + 4, cellWidth - 8, cellHeight - 8, 10);
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.9)';
      strokeRoundedRect(ctx, x + 4, y + 4, cellWidth - 8, cellHeight - 8, 10);
    } else if (input.shovelActive && occupied) {
      ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
      fillRoundedRect(ctx, x + 4, y + 4, cellWidth - 8, cellHeight - 8, 10);
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.95)';
      strokeRoundedRect(ctx, x + 4, y + 4, cellWidth - 8, cellHeight - 8, 10);
    } else if (previewMode === 'grid-blocked') {
      ctx.fillStyle = 'rgba(239, 68, 68, 0.24)';
      fillRoundedRect(ctx, x + 4, y + 4, cellWidth - 8, cellHeight - 8, 10);
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(220, 38, 38, 0.95)';
      strokeRoundedRect(ctx, x + 4, y + 4, cellWidth - 8, cellHeight - 8, 10);

      // Clear corner X badge showing cell cannot be deployed onto
      const bx = x + cellWidth - 20;
      const by = y + 20;
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.arc(bx, by, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#fffbeb';
      ctx.beginPath();
      ctx.moveTo(bx - 4.5, by - 4.5);
      ctx.lineTo(bx + 4.5, by + 4.5);
      ctx.moveTo(bx + 4.5, by - 4.5);
      ctx.lineTo(bx - 4.5, by + 4.5);
      ctx.stroke();
    }
  }

  private drawLaneSweepers(ctx: CanvasRenderingContext2D): void {
    const { originY, cellHeight, rows } = DEFAULT_GRID_LAYOUT;
    const sweeperState = this.imageCache.get(ASSET_PATHS.laneSweeper);

    for (let r = 0; r < rows; r++) {
      const footY = originY + r * cellHeight + cellHeight * 0.86;
      const cx = 176;

      // Ground contact shadow aligned under wheels
      ctx.fillStyle = 'rgba(22, 18, 10, 0.28)';
      ctx.beginPath();
      ctx.ellipse(cx, footY - 2, 38, 11, 0, 0, Math.PI * 2);
      ctx.fill();

      if (sweeperState.status === 'loaded') {
        const size = 94;
        ctx.drawImage(
          sweeperState.image,
          cx - size / 2,
          footY - size + 6,
          size,
          size
        );
      } else {
        ctx.fillStyle = '#9e6833';
        ctx.strokeStyle = INK_BROWN;
        ctx.lineWidth = 3;
        fillRoundedRect(ctx, cx - 28, footY - 46, 56, 36, 8);
        strokeRoundedRect(ctx, cx - 28, footY - 46, 56, 36, 8);
      }
    }
  }

  private drawOcSpriteOrFallback(
    ctx: CanvasRenderingContext2D,
    options: {
      artworkPath: string;
      displayName: string;
      themeColor: string;
      cx: number;
      footY: number;
      size: number;
      timeSec: number;
      phaseOffset: number;
      flipHorizontal?: boolean;
      alpha?: number;
      hpRatio?: number;
    }
  ): void {
    const {
      artworkPath,
      displayName,
      themeColor,
      cx,
      footY,
      size,
      timeSec,
      phaseOffset,
      flipHorizontal = false,
      alpha = 1,
      hpRatio = 1
    } = options;

    const assetState = this.imageCache.get(artworkPath);
    const breath = Math.sin(timeSec * 3.2 + phaseOffset) * 0.035;

    // Ground contact shadow anchored under feet
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(20, 28, 14, 0.30)';
    ctx.beginPath();
    ctx.ellipse(cx, footY, size * 0.33, size * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(cx, footY);
    ctx.scale((flipHorizontal ? -1 : 1) * (1 - breath * 0.5), 1 + breath);

    if (assetState.status === 'loaded') {
      // Loaded artwork: feet sit on (0, 0); permanent name badge stays hidden
      ctx.drawImage(assetState.image, -size / 2, -size + 6, size, size);
      ctx.restore();
      return;
    }

    // Missing artwork fallback: compact badge with name + HP bar
    const cardW = size * 0.74;
    const cardH = size * 0.76;
    ctx.fillStyle = themeColor;
    fillRoundedRect(ctx, -cardW / 2, -cardH - 4, cardW, cardH, 14);
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK_BROWN;
    strokeRoundedRect(ctx, -cardW / 2, -cardH - 4, cardW, cardH, 14);

    ctx.fillStyle = '#fffbeb';
    ctx.font = 'bold 26px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(displayName.slice(0, 1), 0, -cardH * 0.55);
    ctx.restore();

    // Missing-art permanent name & HP bar
    if (alpha >= 0.9) {
      const barW = 84;
      const barY = footY - size * 0.94;
      ctx.fillStyle = 'rgba(30, 20, 10, 0.82)';
      fillRoundedRect(ctx, cx - barW / 2, barY - 22, barW, 18, 5);
      ctx.fillStyle = '#fef3c7';
      ctx.font = 'bold 11px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(displayName.slice(0, 7), cx, barY - 13);

      ctx.fillStyle = 'rgba(20, 16, 12, 0.85)';
      fillRoundedRect(ctx, cx - barW / 2, barY, barW, 8, 4);
      ctx.fillStyle = '#4ade80';
      fillRoundedRect(
        ctx,
        cx - barW / 2 + 1,
        barY + 1,
        Math.max(4, (barW - 2) * hpRatio),
        6,
        3
      );
    }
  }

  private drawDefendersAndGhost(
    ctx: CanvasRenderingContext2D,
    input: PvzRenderInput,
    previewMode: CardHoverPreviewMode
  ): void {
    const { originX, originY, cellWidth, cellHeight } = DEFAULT_GRID_LAYOUT;

    const sorted = [...input.placedUnits].sort((a, b) => a.row - b.row);
    for (const unit of sorted) {
      const cx = originX + unit.col * cellWidth + cellWidth / 2;
      const footY = originY + unit.row * cellHeight + cellHeight * 0.86;
      this.drawOcSpriteOrFallback(ctx, {
        artworkPath: unit.card.oc.artwork,
        displayName: unit.card.oc.name,
        themeColor: unit.card.oc.themeColor,
        cx,
        footY,
        size: 112,
        timeSec: input.timeSec,
        phaseOffset: unit.row * 0.9 + unit.col * 0.5
      });
    }

    if (previewMode === 'grid-ghost' && input.selectedCardId && input.hoverGrid) {
      const { row, col } = input.hoverGrid;
      const selectedCard = input.content.defenderCardById.get(
        input.selectedCardId
      );
      if (selectedCard) {
        const cx = originX + col * cellWidth + cellWidth / 2;
        const footY = originY + row * cellHeight + cellHeight * 0.86;
        this.drawOcSpriteOrFallback(ctx, {
          artworkPath: selectedCard.oc.artwork,
          displayName: selectedCard.oc.name,
          themeColor: selectedCard.oc.themeColor,
          cx,
          footY,
          size: 112,
          timeSec: input.timeSec,
          phaseOffset: 0,
          alpha: 0.55
        });
      }
    }
  }

  private drawClones(
    ctx: CanvasRenderingContext2D,
    input: PvzRenderInput
  ): void {
    const { originY, cellHeight } = DEFAULT_GRID_LAYOUT;
    const sorted = [...input.previewClones].sort((a, b) => a.row - b.row);

    for (const clone of sorted) {
      const { prototype, oc } = clone.prototypeEntry;
      const artworkPath = prototype.artwork ?? oc.artwork;
      const flipHorizontal = !prototype.artwork;
      const footY = originY + clone.row * cellHeight + cellHeight * 0.86;
      const size = 110;
      const bob = Math.abs(Math.sin(input.timeSec * 3.1 + clone.row)) * 3;

      this.drawOcSpriteOrFallback(ctx, {
        artworkPath,
        displayName: prototype.displayName,
        themeColor: oc.themeColor,
        cx: clone.worldX,
        footY: footY - bob,
        size,
        timeSec: input.timeSec,
        phaseOffset: clone.row * 1.3,
        flipHorizontal
      });

      if (clone.equipment) {
        const eqState = clone.equipment.icon
          ? this.imageCache.get(clone.equipment.icon)
          : null;
        if (eqState && eqState.status === 'loaded') {
          const helmW = 48;
          const helmH = 48;
          ctx.drawImage(
            eqState.image,
            clone.worldX - helmW / 2 + 2,
            footY - bob - size * 1.12,
            helmW,
            helmH
          );
        } else {
          ctx.fillStyle = clone.equipment.overlayColor;
          ctx.strokeStyle = INK_BROWN;
          ctx.lineWidth = 2.5;
          fillRoundedRect(
            ctx,
            clone.worldX - 20,
            footY - bob - size * 0.92,
            40,
            24,
            6
          );
          strokeRoundedRect(
            ctx,
            clone.worldX - 20,
            footY - bob - size * 0.92,
            40,
            24,
            6
          );
        }
      }
    }
  }

  private drawSeedBankHud(
    ctx: CanvasRenderingContext2D,
    input: PvzRenderInput
  ): void {
    this.drawWoodPlaque(ctx, HUD_LAYOUT.seedBank, 12);

    // Sun / Energy counter well
    const sunRect = HUD_LAYOUT.sunCounter;
    ctx.fillStyle = 'rgba(44, 24, 9, 0.62)';
    fillRoundedRect(ctx, sunRect.x, sunRect.y, sunRect.w, sunRect.h, 8);
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(30, 15, 4, 0.75)';
    strokeRoundedRect(ctx, sunRect.x, sunRect.y, sunRect.w, sunRect.h, 8);

    const orbCenterX = sunRect.x + sunRect.w / 2;
    const orbCenterY = sunRect.y + 34;
    const sunState = this.imageCache.get(ASSET_PATHS.sunOrb);
    if (sunState.status === 'loaded') {
      const s = 60;
      ctx.drawImage(sunState.image, orbCenterX - s / 2, orbCenterY - s / 2, s, s);
    } else {
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(orbCenterX, orbCenterY, 22, 0, Math.PI * 2);
      ctx.fill();
    }

    // Parchment numeric counter box
    this.drawParchmentRect(
      ctx,
      {
        x: sunRect.x + 8,
        y: sunRect.y + 64,
        w: sunRect.w - 16,
        h: 26
      },
      5
    );
    ctx.lineWidth = 2;
    ctx.strokeStyle = INK_BROWN;
    strokeRoundedRect(
      ctx,
      sunRect.x + 8,
      sunRect.y + 64,
      sunRect.w - 16,
      26,
      5
    );
    ctx.fillStyle = '#291707';
    ctx.font = '900 20px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(input.resource), orbCenterX, sunRect.y + 78);

    // 8 Seed Packet Slots
    for (let i = 0; i < HUD_LAYOUT.cardSlotCount; i++) {
      const slot = getCardSlotRect(i);
      const card = input.content.defenderCards[i];

      if (!card) {
        // Quiet recessed empty wood slot
        ctx.fillStyle = 'rgba(46, 25, 10, 0.36)';
        fillRoundedRect(ctx, slot.x, slot.y, slot.w, slot.h, 7);
        ctx.strokeStyle = 'rgba(30, 15, 4, 0.42)';
        ctx.lineWidth = 1.5;
        strokeRoundedRect(ctx, slot.x, slot.y, slot.w, slot.h, 7);
        continue;
      }

      const isSelected = input.selectedCardId === card.cardId;
      const isHovered =
        input.hoverWorld !== null && pointInRect(input.hoverWorld, slot);
      const canAfford = input.resource >= card.form.cost;
      const isFlashing =
        input.insufficientCardId === card.cardId &&
        (input.insufficientPulse ?? 0) > 0;
      const pulse = isFlashing ? (input.insufficientPulse ?? 0) : 0;
      const xShake = isFlashing ? Math.sin(pulse * Math.PI * 5) * 4 : 0;
      const yOffset = isSelected ? -5 : isHovered && canAfford ? -2 : 0;

      const cardRect: Rect = {
        x: slot.x + xShake,
        y: slot.y + yOffset,
        w: slot.w,
        h: slot.h
      };

      if (isSelected) {
        ctx.fillStyle = 'rgba(250, 204, 21, 0.45)';
        fillRoundedRect(
          ctx,
          cardRect.x - 4,
          cardRect.y - 4,
          cardRect.w + 8,
          cardRect.h + 8,
          10
        );
      }

      this.drawParchmentRect(ctx, cardRect, 7, !canAfford);

      // Soft meadow inset behind portrait
      ctx.fillStyle = canAfford
        ? 'rgba(134, 194, 96, 0.38)'
        : 'rgba(100, 110, 96, 0.30)';
      fillRoundedRect(
        ctx,
        cardRect.x + 5,
        cardRect.y + 6,
        cardRect.w - 10,
        cardRect.h - 32,
        5
      );

      // Portrait thumbnail or simple fallback emblem
      const artState = this.imageCache.get(card.oc.artwork);
      ctx.save();
      if (!canAfford) ctx.globalAlpha = 0.55;
      if (artState.status === 'loaded') {
        const iconSize = 56;
        ctx.drawImage(
          artState.image,
          cardRect.x + (cardRect.w - iconSize) / 2,
          cardRect.y + 8,
          iconSize,
          iconSize
        );
      } else {
        ctx.fillStyle = card.oc.themeColor;
        ctx.beginPath();
        ctx.arc(
          cardRect.x + cardRect.w / 2,
          cardRect.y + 36,
          20,
          0,
          Math.PI * 2
        );
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = INK_BROWN;
        ctx.stroke();
        ctx.fillStyle = '#fffbeb';
        ctx.font = 'bold 16px "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(
          card.oc.name.slice(0, 1),
          cardRect.x + cardRect.w / 2,
          cardRect.y + 37
        );
      }
      ctx.restore();

      // Cost strip
      ctx.fillStyle = isFlashing ? '#fecaca' : canAfford ? '#fffbeb' : '#cbd5e1';
      fillRoundedRect(
        ctx,
        cardRect.x + 6,
        cardRect.y + cardRect.h - 24,
        cardRect.w - 12,
        18,
        4
      );
      ctx.fillStyle = canAfford ? '#291707' : '#991b1b';
      ctx.font = 'bold 14px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        String(card.form.cost),
        cardRect.x + cardRect.w / 2,
        cardRect.y + cardRect.h - 14
      );

      ctx.lineWidth = isFlashing
        ? 3.5
        : isSelected
          ? 3.5
          : isHovered && canAfford
            ? 3
            : 2.5;
      ctx.strokeStyle = isFlashing
        ? '#ef4444'
        : isSelected
          ? '#facc15'
          : isHovered && canAfford
            ? '#65a30d'
            : INK_BROWN;
      strokeRoundedRect(
        ctx,
        cardRect.x,
        cardRect.y,
        cardRect.w,
        cardRect.h,
        7
      );
    }

    // Shovel Slot
    const sh = HUD_LAYOUT.shovelSlot;
    const shovelHovered =
      input.hoverWorld !== null && pointInRect(input.hoverWorld, sh);
    this.drawWoodPlaque(ctx, sh, 12, {
      hovered: shovelHovered,
      active: input.shovelActive
    });

    ctx.fillStyle = 'rgba(40, 22, 8, 0.66)';
    ctx.beginPath();
    ctx.arc(sh.x + sh.w / 2, sh.y + sh.h / 2, 34, 0, Math.PI * 2);
    ctx.fill();

    if (!input.shovelActive) {
      const shState = this.imageCache.get(ASSET_PATHS.shovel);
      if (shState.status === 'loaded') {
        const s = 68;
        ctx.drawImage(
          shState.image,
          sh.x + (sh.w - s) / 2,
          sh.y + (sh.h - s) / 2,
          s,
          s
        );
      }
    }
  }

  private drawTopRightButtons(
    ctx: CanvasRenderingContext2D,
    input: PvzRenderInput
  ): void {
    const speedHovered =
      input.hoverWorld !== null &&
      pointInRect(input.hoverWorld, HUD_LAYOUT.speedButton);
    this.drawWoodPlaque(ctx, HUD_LAYOUT.speedButton, 10, {
      hovered: speedHovered,
      active: input.speedMultiplier === 2
    });
    ctx.fillStyle = '#fef3c7';
    ctx.font = 'bold 18px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      `倍速 ${input.speedMultiplier}x`,
      HUD_LAYOUT.speedButton.x + HUD_LAYOUT.speedButton.w / 2,
      HUD_LAYOUT.speedButton.y + HUD_LAYOUT.speedButton.h / 2
    );

    const menuHovered =
      input.hoverWorld !== null &&
      pointInRect(input.hoverWorld, HUD_LAYOUT.menuButton);
    this.drawWoodPlaque(ctx, HUD_LAYOUT.menuButton, 10, {
      hovered: menuHovered
    });
    ctx.fillStyle = '#fef3c7';
    ctx.fillText(
      '菜单',
      HUD_LAYOUT.menuButton.x + HUD_LAYOUT.menuButton.w / 2,
      HUD_LAYOUT.menuButton.y + HUD_LAYOUT.menuButton.h / 2
    );
  }

  private drawWaveProgressBar(
    ctx: CanvasRenderingContext2D,
    input: PvzRenderInput
  ): void {
    const barX = 1236;
    const barY = 848;
    const barW = 336;
    const barH = 30;

    this.drawWoodPlaque(
      ctx,
      { x: barX - 6, y: barY - 5, w: barW + 12, h: barH + 10 },
      11
    );

    ctx.fillStyle = '#241a10';
    fillRoundedRect(ctx, barX, barY, barW, barH, 7);

    const clamped = Math.max(0.05, Math.min(1, input.waveProgress));
    const fillW = Math.round(barW * clamped);
    ctx.fillStyle = '#6cc63d';
    fillRoundedRect(ctx, barX + barW - fillW, barY + 3, fillW, barH - 6, 5);

    const flagState = this.imageCache.get(ASSET_PATHS.waveFlag);
    for (const ratio of [0.5, 0.92]) {
      const fx = barX + barW * (1 - ratio);
      if (flagState.status === 'loaded') {
        ctx.drawImage(flagState.image, fx - 8, barY - 28, 26, 26);
      } else {
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(fx, barY - 14, 10, 10);
      }
    }

    // Subtle dark pill behind level name so text reads cleanly on bushes
    ctx.font = 'bold 14px "Microsoft YaHei", sans-serif';
    const textW = ctx.measureText(input.levelName).width + 20;
    ctx.fillStyle = 'rgba(40, 24, 10, 0.78)';
    fillRoundedRect(ctx, barX - textW - 12, barY + 1, textW, barH - 2, 8);
    ctx.strokeStyle = INK_BROWN;
    ctx.lineWidth = 2;
    strokeRoundedRect(ctx, barX - textW - 12, barY + 1, textW, barH - 2, 8);

    ctx.fillStyle = '#fef3c7';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(input.levelName, barX - 12 - textW / 2, barY + barH / 2);
  }

  private drawHeldCursorItem(
    ctx: CanvasRenderingContext2D,
    input: PvzRenderInput,
    previewMode: CardHoverPreviewMode
  ): void {
    if (!input.hoverWorld) return;
    if (input.shovelActive) {
      const shState = this.imageCache.get(ASSET_PATHS.shovel);
      if (shState.status === 'loaded') {
        ctx.drawImage(
          shState.image,
          input.hoverWorld.x - 16,
          input.hoverWorld.y - 44,
          64,
          64
        );
      }
      return;
    }

    // Mutually exclusive: only draw floating cursor icon outside the 5x9 grid
    if (previewMode === 'cursor-held' && input.selectedCardId) {
      const card = input.content.defenderCardById.get(input.selectedCardId);
      if (card) {
        const artState = this.imageCache.get(card.oc.artwork);
        ctx.save();
        ctx.globalAlpha = 0.85;
        if (artState.status === 'loaded') {
          ctx.drawImage(
            artState.image,
            input.hoverWorld.x - 36,
            input.hoverWorld.y - 36,
            72,
            72
          );
        } else {
          ctx.fillStyle = card.oc.themeColor;
          ctx.beginPath();
          ctx.arc(input.hoverWorld.x, input.hoverWorld.y, 26, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }
  }
}
