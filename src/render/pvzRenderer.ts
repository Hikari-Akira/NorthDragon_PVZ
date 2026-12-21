import type {
  ClonePrototypeEntry,
  ContentBundle,
  DefenderCardEntry
} from '@/content/registry';
import type { EquipmentConfig } from '@/content/schemas';
import type { BattleSnapshot, Drop, Projectile } from '@/core/battleTypes';
import { FIXED_TICK_RATE, LOGICAL_HEIGHT, LOGICAL_WIDTH, secondsToTicks } from '@/core/constants';
import type { BattleEffects } from './battleEffects';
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
  unitId?: number;
  row: number;
  col: number;
  card: DefenderCardEntry;
  hp?: number;
  maxHp?: number;
}

export interface ClonePreviewUnit {
  unitId?: number;
  row: number;
  worldX: number;
  prototypeEntry: ClonePrototypeEntry;
  equipment?: EquipmentConfig;
  hp?: number;
  maxHp?: number;
  armorHp?: number;
  maxArmorHp?: number;
}

export interface PvzRenderInput {
  cards?: readonly DefenderCardEntry[];
  activeLanes?: readonly number[] | undefined;
  nextSpawn?: BattleSnapshot['nextSpawn'];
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
  isPaused?: boolean;
  cooldownTicks?: Record<string, number>;
  feedbackCardId?: string | null;
  feedbackKind?: 'none' | 'insufficient' | 'cooldown';
  feedbackPulse?: number;
  projectiles?: readonly Projectile[];
  drops?: readonly Drop[];
  guardAvailable?: readonly boolean[];
  spawnedCount?: number;
  totalSpawns?: number;
  showWaveCount?: boolean;
  battleTick?: number;
  effects?: BattleEffects;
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
    if (input.activeLanes) this.drawActiveLanes(ctx, input.activeLanes);
    if (input.showDebugGrid) {
      this.drawDebugGridOverlay(ctx);
    }
    this.drawTileHighlights(ctx, input, previewMode);
    this.drawLaneSweepers(ctx, input);
    this.drawDefendersAndGhost(ctx, input, previewMode);
    this.drawIncoming(ctx, input);
    this.drawClones(ctx, input);
    this.drawProjectiles(ctx, input);
    this.drawSweeperDashes(ctx, input);
    this.drawDrops(ctx, input);
    this.drawBattleEffects(ctx, input);
    this.drawSeedBankHud(ctx, input);
    this.drawTopRightButtons(ctx, input);
    this.drawWaveProgressBar(ctx, input);
    this.drawFlyingOrbs(ctx, input);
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

  private drawActiveLanes(ctx: CanvasRenderingContext2D, lanes: readonly number[]): void {
    const { originX, originY, cellWidth, cellHeight, cols, rows } = DEFAULT_GRID_LAYOUT;
    ctx.save();
    for (let row = 0; row < rows; row++) {
      const y = originY + row * cellHeight;
      if (lanes.includes(row)) {
        ctx.fillStyle = 'rgba(255, 251, 157, .08)';
        fillRoundedRect(ctx, originX, y, cellWidth * cols, cellHeight, 14);
        ctx.strokeStyle = 'rgba(255, 245, 174, .90)';
        ctx.lineWidth = 3;
        strokeRoundedRect(ctx, originX, y + 1, cellWidth * cols, cellHeight - 2, 14);
        ctx.strokeStyle = 'rgba(255, 253, 214, .42)';
        ctx.lineWidth = 2;
        for (let col = 1; col < cols; col++) {
          const x = originX + col * cellWidth;
          ctx.beginPath();
          ctx.moveTo(x, y + 6);
          ctx.lineTo(x, y + cellHeight - 6);
          ctx.stroke();
        }
      } else {
        const shade = ctx.createLinearGradient(0, y, 0, y + cellHeight);
        shade.addColorStop(0, lanes.includes(row - 1) ? 'rgba(16,40,32,.45)' : 'rgba(16,40,32,.23)');
        shade.addColorStop(1, lanes.includes(row + 1) ? 'rgba(16,40,32,.45)' : 'rgba(16,40,32,.23)');
        ctx.fillStyle = shade;
        ctx.fillRect(0, row === 0 ? 0 : y, LOGICAL_WIDTH, cellHeight +
          (row === 0 ? originY : 0) + (row === rows - 1 ? LOGICAL_HEIGHT - y - cellHeight : 0));
      }
    }
    ctx.restore();
  }

  private drawIncoming(ctx: CanvasRenderingContext2D, input: PvzRenderInput): void {
    const spawn = input.nextSpawn;
    if (!spawn || spawn.ticksLeft > 6 * FIXED_TICK_RATE) return;
    const { originY, cellHeight } = DEFAULT_GRID_LAYOUT;
    const y = originY + (spawn.row + 0.5) * cellHeight;
    const seconds = Math.ceil(spawn.ticksLeft / FIXED_TICK_RATE);
    ctx.save();
    ctx.translate(1342 + 4 * Math.sin(input.timeSec * 5), y);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(24, -25);
    ctx.lineTo(165, -25);
    ctx.lineTo(157, 0);
    ctx.lineTo(165, 25);
    ctx.lineTo(24, 25);
    ctx.closePath();
    ctx.fillStyle = '#953d37';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#ffe7a4';
    ctx.stroke();
    ctx.fillStyle = '#fff9da';
    ctx.font = 'bold 21px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${spawn.armored ? '重甲' : '来敌'}  ${seconds} 秒`, 87, 0);
    ctx.restore();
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

  private drawLaneSweepers(
    ctx: CanvasRenderingContext2D,
    input: PvzRenderInput
  ): void {
    const { originY, cellHeight, rows } = DEFAULT_GRID_LAYOUT;
    const sweeperState = this.imageCache.get(ASSET_PATHS.laneSweeper);

    for (let r = 0; r < rows; r++) {
      const available = input.guardAvailable?.[r] ?? true;
      if (!available || input.effects?.hasActiveSweeperDash(r)) {
        continue;
      }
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

  private drawSweeperDashes(
    ctx: CanvasRenderingContext2D,
    input: PvzRenderInput
  ): void {
    const dashes = input.effects?.sweeperDashes;
    if (!dashes || dashes.length === 0) return;
    const { originY, cellHeight } = DEFAULT_GRID_LAYOUT;
    const sweeperState = this.imageCache.get(ASSET_PATHS.laneSweeper);

    for (const dash of dashes) {
      const footY = originY + dash.row * cellHeight + cellHeight * 0.86;
      ctx.save();
      ctx.fillStyle = 'rgba(254, 240, 138, 0.42)';
      fillRoundedRect(ctx, Math.max(120, dash.x - 160), footY - 36, 160, 28, 12);
      ctx.fillStyle = 'rgba(22, 18, 10, 0.28)';
      ctx.beginPath();
      ctx.ellipse(dash.x, footY - 2, 38, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      if (sweeperState.status === 'loaded') {
        const size = 98;
        ctx.drawImage(
          sweeperState.image,
          dash.x - size / 2,
          footY - size + 6,
          size,
          size
        );
      } else {
        ctx.fillStyle = '#f59e0b';
        ctx.strokeStyle = INK_BROWN;
        ctx.lineWidth = 3;
        fillRoundedRect(ctx, dash.x - 30, footY - 46, 60, 38, 8);
        strokeRoundedRect(ctx, dash.x - 30, footY - 46, 60, 38, 8);
      }
      ctx.restore();
    }
  }

  private drawCompactBar(
    ctx: CanvasRenderingContext2D,
    cx: number,
    y: number,
    width: number,
    height: number,
    ratio: number,
    fillColor: string
  ): void {
    const clamped = Math.max(0, Math.min(1, ratio));
    ctx.fillStyle = 'rgba(20, 16, 12, 0.85)';
    fillRoundedRect(ctx, cx - width / 2, y, width, height, height / 2);
    if (clamped > 0) {
      ctx.fillStyle = fillColor;
      fillRoundedRect(
        ctx,
        cx - width / 2 + 1,
        y + 1,
        Math.max(3, (width - 2) * clamped),
        Math.max(2, height - 2),
        Math.max(1, (height - 2) / 2)
      );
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
      echo?: boolean;
      alpha?: number;
      hpRatio?: number;
      hitFlash?: number;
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
      hpRatio = 1,
      hitFlash = 0
    } = options;

    const assetState = this.imageCache.get(artworkPath);
    const breath = Math.sin(timeSec * 3.2 + phaseOffset) * 0.035;
    const clampedHp = Math.max(0, Math.min(1, hpRatio));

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
      if (options.echo) {
        ctx.filter = 'sepia(0.8) hue-rotate(225deg) saturate(3) brightness(0.77)';
        ctx.shadowColor = '#512775';
        ctx.shadowBlur = 7;
      }
      ctx.drawImage(assetState.image, -size / 2, -size + 6, size, size);
      ctx.restore();

      if (hitFlash > 0) {
        ctx.save();
        ctx.globalAlpha = Math.min(0.5, hitFlash * 3.4);
        ctx.fillStyle = '#fffbeb';
        ctx.beginPath();
        ctx.ellipse(cx, footY - size * 0.44, size * 0.34, size * 0.36, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      if (alpha >= 0.9 && clampedHp < 0.999) {
        const color = clampedHp > 0.5 ? '#4ade80' : clampedHp > 0.25 ? '#facc15' : '#ef4444';
        this.drawCompactBar(ctx, cx, footY - size * 0.98, 72, 7, clampedHp, color);
      }
      return;
    }

    // Missing artwork fallback: compact badge with name + HP bar
    const cardW = size * 0.74;
    const cardH = size * 0.76;
    ctx.fillStyle = hitFlash > 0 ? '#fecaca' : themeColor;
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

      const hpColor = clampedHp > 0.5 ? '#4ade80' : clampedHp > 0.25 ? '#facc15' : '#ef4444';
      this.drawCompactBar(ctx, cx, barY, barW, 8, clampedHp, hpColor);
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
      const recoil =
        unit.unitId !== undefined
          ? (input.effects?.recoilPulses.get(unit.unitId) ?? 0)
          : 0;
      const hitFlash =
        unit.unitId !== undefined
          ? (input.effects?.hitFlashes.get(unit.unitId) ?? 0)
          : 0;
      const cx = originX + unit.col * cellWidth + cellWidth / 2 - recoil * 28;
      const footY = originY + unit.row * cellHeight + cellHeight * 0.86;
      const hpRatio =
        unit.hp !== undefined && unit.maxHp !== undefined && unit.maxHp > 0
          ? unit.hp / unit.maxHp
          : 1;
      this.drawOcSpriteOrFallback(ctx, {
        artworkPath: unit.card.oc.artwork,
        flipHorizontal: !!unit.card.oc.facesLeft,
        displayName: unit.card.oc.name,
        themeColor: unit.card.oc.themeColor,
        cx,
        footY,
        size: 112,
        timeSec: input.timeSec,
        phaseOffset: unit.row * 0.9 + unit.col * 0.5,
        hpRatio,
        hitFlash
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
          flipHorizontal: !!selectedCard.oc.facesLeft,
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
      const flipHorizontal = !prototype.artwork && !oc.facesLeft;
      const footY = originY + clone.row * cellHeight + cellHeight * 0.86;
      const size = 110;
      const bob = Math.abs(Math.sin(input.timeSec * 3.1 + clone.row)) * 3;
      const hitFlash =
        clone.unitId !== undefined
          ? (input.effects?.hitFlashes.get(clone.unitId) ?? 0)
          : 0;
      const hpRatio =
        clone.hp !== undefined && clone.maxHp !== undefined && clone.maxHp > 0
          ? clone.hp / clone.maxHp
          : 1;

      this.drawOcSpriteOrFallback(ctx, {
        artworkPath,
        displayName: prototype.displayName,
        themeColor: oc.themeColor,
        cx: clone.worldX,
        footY: footY - bob,
        size,
        timeSec: input.timeSec,
        phaseOffset: clone.row * 1.3,
        flipHorizontal,
        echo: !prototype.artwork,
        hpRatio,
        hitFlash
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
        if (
          clone.armorHp !== undefined &&
          clone.maxArmorHp !== undefined &&
          clone.maxArmorHp > 0
        ) {
          this.drawCompactBar(
            ctx,
            clone.worldX,
            footY - bob - size * 1.2,
            66,
            6,
            clone.armorHp / clone.maxArmorHp,
            '#93c5fd'
          );
        }
      }
    }
  }

  private drawProjectiles(
    ctx: CanvasRenderingContext2D,
    input: PvzRenderInput
  ): void {
    const shots = input.projectiles;
    if (!shots || shots.length === 0) return;
    const { originY, cellHeight } = DEFAULT_GRID_LAYOUT;

    for (const shot of shots) {
      const y = originY + shot.row * cellHeight + cellHeight * 0.49;
      const color = input.effects?.projectileColors.get(shot.id) ?? '#38bdf8';

      ctx.save();
      // Subtle frost/star tail
      ctx.fillStyle = `${color}44`;
      ctx.beginPath();
      ctx.ellipse(shot.x - 14, y, 22, 8, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = color;
      ctx.strokeStyle = INK_BROWN;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(shot.x + 15, y);
      ctx.lineTo(shot.x - 1, y - 10);
      ctx.lineTo(shot.x - 12, y);
      ctx.lineTo(shot.x - 1, y + 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#f0f9ff';
      ctx.beginPath();
      ctx.arc(shot.x - 3, y - 3, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawDrops(
    ctx: CanvasRenderingContext2D,
    input: PvzRenderInput
  ): void {
    const drops = input.drops;
    if (!drops || drops.length === 0) return;
    const sunState = this.imageCache.get(ASSET_PATHS.sunOrb);
    const tick = input.battleTick ?? 0;

    for (const drop of drops) {
      const bob = Math.sin(input.timeSec * 4 + drop.id) * 4;
      const nearExpiry = drop.expiresTick - tick <= 2 * FIXED_TICK_RATE;
      const pulse = nearExpiry ? 1 + Math.sin(input.timeSec * 18) * 0.12 : 1;
      const y = drop.y + bob;

      ctx.save();
      if (tick < drop.landTick && drop.source === 'sky') {
        ctx.fillStyle = 'rgba(69, 46, 8, .24)';
        ctx.beginPath();
        ctx.ellipse(drop.x, drop.landingY + 22, 20, 6, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      if (nearExpiry) ctx.globalAlpha = .74 + .26 * Math.sin(input.timeSec * 12);
      ctx.translate(drop.x, y);
      ctx.scale(pulse, pulse);

      ctx.fillStyle = nearExpiry
        ? 'rgba(254, 240, 138, 0.56)'
        : 'rgba(253, 224, 71, 0.34)';
      ctx.beginPath();
      ctx.arc(0, 0, 34, 0, Math.PI * 2);
      ctx.fill();

      if (sunState.status === 'loaded') {
        const s = 54;
        ctx.drawImage(sunState.image, -s / 2, -s / 2, s, s);
      } else {
        ctx.fillStyle = '#facc15';
        ctx.strokeStyle = INK_BROWN;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      ctx.fillStyle = 'rgba(41, 23, 7, 0.85)';
      fillRoundedRect(ctx, -22, 18, 44, 17, 6);
      ctx.fillStyle = '#fef08a';
      ctx.font = 'bold 12px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(drop.amount), 0, 27);
      ctx.restore();
    }
  }

  private drawBattleEffects(
    ctx: CanvasRenderingContext2D,
    input: PvzRenderInput
  ): void {
    const fx = input.effects;
    if (!fx) return;
    const { originY, cellHeight } = DEFAULT_GRID_LAYOUT;

    for (const muzzle of fx.muzzleFlashes) {
      const t = muzzle.life / muzzle.maxLife;
      const y = originY + muzzle.row * cellHeight + cellHeight * 0.49;
      ctx.save();
      ctx.globalAlpha = t * 0.85;
      ctx.fillStyle = muzzle.color;
      ctx.beginPath();
      ctx.arc(muzzle.x, y, 10 + (1 - t) * 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const puff of fx.burstPuffs) {
      const t = puff.life / puff.maxLife;
      const progress = 1 - t;
      ctx.save();
      ctx.globalAlpha = t * 0.78;
      ctx.strokeStyle = puff.color;
      ctx.lineWidth = puff.kind === 'armor' ? 4 : 3;
      ctx.beginPath();
      ctx.arc(puff.x, puff.y, puff.radius * (0.35 + progress * 0.7), 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = puff.color;
      ctx.globalAlpha = t * 0.25;
      ctx.fill();
      ctx.restore();
    }

    for (const helm of fx.brokenHelms) {
      const eq = input.content.equipmentById.get(helm.equipmentId);
      const t = helm.life / helm.maxLife;
      ctx.save();
      ctx.globalAlpha = Math.min(1, t * 1.4);
      ctx.translate(helm.x, helm.y);
      ctx.rotate(helm.rot);
      const eqState = eq?.icon ? this.imageCache.get(eq.icon) : null;
      if (eqState && eqState.status === 'loaded') {
        ctx.drawImage(eqState.image, -24, -24, 48, 48);
      } else {
        ctx.fillStyle = eq?.overlayColor ?? '#94a3b8';
        ctx.strokeStyle = INK_BROWN;
        ctx.lineWidth = 2.5;
        fillRoundedRect(ctx, -18, -12, 36, 24, 6);
        strokeRoundedRect(ctx, -18, -12, 36, 24, 6);
      }
      ctx.restore();
    }

    for (const txt of fx.floatingTexts) {
      const t = txt.life / txt.maxLife;
      ctx.save();
      ctx.globalAlpha = Math.min(1, t * 1.6);
      ctx.font = `900 ${Math.round(18 * txt.scale)}px "Microsoft YaHei", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(35, 19, 6, 0.9)';
      ctx.strokeText(txt.text, txt.x, txt.y);
      ctx.fillStyle = txt.color;
      ctx.fillText(txt.text, txt.x, txt.y);
      ctx.restore();
    }
  }

  private drawFlyingOrbs(
    ctx: CanvasRenderingContext2D,
    input: PvzRenderInput
  ): void {
    const orbs = input.effects?.flyingOrbs;
    if (!orbs || orbs.length === 0) return;
    const sunState = this.imageCache.get(ASSET_PATHS.sunOrb);

    for (const orb of orbs) {
      const progress = 1 - orb.life / orb.maxLife;
      const ease = 1 - (1 - progress) * (1 - progress);
      const x = orb.startX + (orb.targetX - orb.startX) * ease;
      const y =
        orb.startY +
        (orb.targetY - orb.startY) * ease -
        Math.sin(progress * Math.PI) * 54;
      const size = 46 * (1 - progress * 0.35);

      ctx.save();
      ctx.globalAlpha = Math.min(1, (1 - progress) * 2.2);
      if (sunState.status === 'loaded') {
        ctx.drawImage(sunState.image, x - size / 2, y - size / 2, size, size);
      } else {
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(x, y, size * 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawTactics(
    ctx: CanvasRenderingContext2D, input: PvzRenderInput, cards: readonly DefenderCardEntry[]
  ): void {
    const start = getCardSlotRect(cards.length).x + 6;
    const width = HUD_LAYOUT.seedBank.x + HUD_LAYOUT.seedBank.w - start - 14;
    const card = cards.find(c => c.cardId === input.selectedCardId) ??
      cards.find((_, i) => input.hoverWorld && pointInRect(input.hoverWorld, getCardSlotRect(i))) ??
      cards[0];
    if (!card) return;
    const form = card.form;
    const cooldown = input.cooldownTicks?.[card.cardId] ?? 0;
    const missing = form.cost - input.resource;
    const occupied = input.hoverGrid && input.placedUnits.some(u =>
      u.row === input.hoverGrid?.row && u.col === input.hoverGrid.col);
    const role = form.archetype === 'shooter' ? '射手' : form.archetype === 'producer' ? '产费' : '阻挡';
    let title = `${card.oc.name}  ·  ${role}`;
    let line: string;
    if (input.shovelActive) {
      title = '撤回';
      line = '点选己方角色，返还一半日光。右键取消。';
    } else if (input.selectedCardId) {
      title += '  ·  选择位置';
      line = occupied ? '这里已经有人了，换个空格吧。'
        : '点击亮起的草地部署，右键取消。';
    } else if (cooldown) {
      title += '  ·  冷却中';
      line = form.archetype === 'shooter'
        ? '同一行可以放多名射手，一起拦住复制体。'
        : '卡片冷却结束后，可以再次部署。';
    } else if (missing > 0) {
      title += `  ·  还差 ${missing} 日光`;
      line = input.isPaused ? '继续战斗后，划过或点击日光即可收集。'
        : '鼠标划过或点击金色日光即可收集，别让它消失。';
    } else if (form.archetype === 'shooter') {
      title += '  ·  可部署';
      line = input.placedUnits.length
        ? '点击左侧卡片，再选一个空格补充火力。'
        : '点击左侧卡片，再点亮起的一行。靠左放，能多打几次。';
    } else {
      line = form.archetype === 'producer'
        ? `每 ${form.params.produceIntervalSec} 秒产出 ${form.params.produceAmount} 日光，划过收集。`
        : '放在射手前方，拦住同一行的来敌。';
    }
    ctx.save();
    ctx.fillStyle = 'rgba(44, 22, 7, .68)';
    fillRoundedRect(ctx, start, 23, width, 91, 9);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffe098';
    ctx.font = 'bold 23px "Microsoft YaHei", sans-serif';
    ctx.fillText(title, start + 20, 50, width - 40);
    ctx.fillStyle = '#fff8dd';
    ctx.font = 'bold 18px "Microsoft YaHei", sans-serif';
    ctx.fillText(line, start + 20, 87, width - 40);
    ctx.restore();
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

    const cards = input.cards ?? input.content.defenderCards;
    if (cards.length <= 3 && input.cards) this.drawTactics(ctx, input, cards);

    for (let i = 0; i < HUD_LAYOUT.cardSlotCount; i++) {
      const slot = getCardSlotRect(i);
      const card = cards[i];
      if (!card) break;

      const isSelected = input.selectedCardId === card.cardId;
      const isHovered =
        input.hoverWorld !== null && pointInRect(input.hoverWorld, slot);
      const canAfford = input.resource >= card.form.cost;
      const cooldownTicks = input.cooldownTicks?.[card.cardId] ?? 0;
      const isOnCooldown = cooldownTicks > 0;
      const usable = canAfford && !isOnCooldown;
      const activeFeedbackCard = input.feedbackCardId ?? input.insufficientCardId;
      const activeFeedbackPulse = input.feedbackPulse ?? input.insufficientPulse ?? 0;
      const activeFeedbackKind =
        input.feedbackKind && input.feedbackKind !== 'none'
          ? input.feedbackKind
          : input.insufficientCardId
            ? 'insufficient'
            : 'none';
      const isFlashing =
        activeFeedbackCard === card.cardId && activeFeedbackPulse > 0;
      const pulse = isFlashing ? activeFeedbackPulse : 0;
      const xShake = isFlashing ? Math.sin(pulse * Math.PI * 5) * 4 : 0;
      const yOffset = isSelected ? -5 : isHovered && usable ? -2 : 0;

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

      this.drawParchmentRect(ctx, cardRect, 7, !usable);

      // Soft meadow inset behind portrait
      ctx.fillStyle = usable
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
      if (!usable) ctx.globalAlpha = 0.55;
      if (artState.status === 'loaded') {
        const iconSize = 60;
        ctx.drawImage(
          artState.image,
          artState.image.naturalWidth * 0.15, 0,
          artState.image.naturalWidth * 0.70, artState.image.naturalHeight * 0.70,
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

      // Cooldown curtain & remaining seconds from BattleSnapshot.cooldownTicks
      if (isOnCooldown) {
        const maxCdTicks = Math.max(1, secondsToTicks(card.form.cooldownSec));
        const ratio = Math.min(1, cooldownTicks / maxCdTicks);
        const curtainH = Math.round((cardRect.h - 24) * ratio);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.58)';
        fillRoundedRect(ctx, cardRect.x + 3, cardRect.y + 3, cardRect.w - 6, curtainH, 5);
        ctx.fillStyle = '#f8fafc';
        ctx.font = '900 18px "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
        const secText = (Math.ceil(cooldownTicks * 10 / FIXED_TICK_RATE) / 10).toFixed(1);
        ctx.strokeText(secText, cardRect.x + cardRect.w / 2, cardRect.y + 38);
        ctx.fillText(secText, cardRect.x + cardRect.w / 2, cardRect.y + 38);
      }

      // Cost strip
      ctx.fillStyle = isFlashing
        ? activeFeedbackKind === 'cooldown'
          ? '#bfdbfe'
          : '#fecaca'
        : canAfford
          ? '#fffbeb'
          : '#cbd5e1';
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
          : isHovered && usable
            ? 3
            : 2.5;
      ctx.strokeStyle = isFlashing
        ? activeFeedbackKind === 'cooldown'
          ? '#3b82f6'
          : '#ef4444'
        : isSelected
          ? '#facc15'
          : isHovered && usable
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
    const pauseHovered =
      input.hoverWorld !== null &&
      pointInRect(input.hoverWorld, HUD_LAYOUT.pauseButton);
    this.drawWoodPlaque(ctx, HUD_LAYOUT.pauseButton, 10, {
      hovered: pauseHovered,
      active: Boolean(input.isPaused)
    });
    ctx.fillStyle = '#fef3c7';
    ctx.font = 'bold 18px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      input.isPaused ? '继续' : '暂停',
      HUD_LAYOUT.pauseButton.x + HUD_LAYOUT.pauseButton.w / 2,
      HUD_LAYOUT.pauseButton.y + HUD_LAYOUT.pauseButton.h / 2
    );

    const speedHovered =
      input.hoverWorld !== null &&
      pointInRect(input.hoverWorld, HUD_LAYOUT.speedButton);
    this.drawWoodPlaque(ctx, HUD_LAYOUT.speedButton, 10, {
      hovered: speedHovered,
      active: input.speedMultiplier === 2
    });
    ctx.fillStyle = '#fef3c7';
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

    const clamped = Math.max(0, Math.min(1, input.waveProgress));
    const fillW = Math.round(barW * clamped);
    if (fillW > 0) {
      ctx.fillStyle = '#6cc63d';
      fillRoundedRect(ctx, barX + barW - fillW, barY + 3, fillW, barH - 6, 5);
    }

    const total = input.totalSpawns ?? 0;
    if (input.showWaveCount && total > 0 && total <= 15) {
      ctx.strokeStyle = 'rgba(255, 248, 220, 0.35)';
      ctx.lineWidth = 1.5;
      for (let i = 1; i < total; i++) {
        const tx = barX + barW * (1 - i / total);
        ctx.beginPath();
        ctx.moveTo(tx, barY + 5);
        ctx.lineTo(tx, barY + barH - 5);
        ctx.stroke();
      }
    }

    const flagState = this.imageCache.get(ASSET_PATHS.waveFlag);
    const flagRatios = input.showWaveCount ? (total > 0 ? [1] : []) : [0.5, 0.92];
    for (const ratio of flagRatios) {
      const fx = barX + barW * (1 - ratio);
      if (flagState.status === 'loaded') {
        ctx.drawImage(flagState.image, fx - 8, barY - 28, 26, 26);
      } else {
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(fx, barY - 14, 10, 10);
      }
    }

    // Subtle dark pill behind level name and live spawn progress
    const labelText = input.showWaveCount
      ? `${input.levelName} · 出场 ${input.spawnedCount ?? 0}/${total}`
      : input.levelName;
    ctx.font = 'bold 14px "Microsoft YaHei", sans-serif';
    const textW = ctx.measureText(labelText).width + 20;
    const pillGap = input.showWaveCount && total > 0 ? 22 : 12;
    ctx.fillStyle = 'rgba(40, 24, 10, 0.78)';
    fillRoundedRect(ctx, barX - textW - pillGap, barY + 1, textW, barH - 2, 8);
    ctx.strokeStyle = INK_BROWN;
    ctx.lineWidth = 2;
    strokeRoundedRect(ctx, barX - textW - pillGap, barY + 1, textW, barH - 2, 8);

    ctx.fillStyle = '#fef3c7';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(labelText, barX - pillGap - textW / 2, barY + barH / 2);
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
