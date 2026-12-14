import type { ContentBundle, DefenderCardEntry } from '@/content/registry';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '@/core/constants';
import { AssetImageCache } from './imageCache';
import {
  DEFAULT_GRID_LAYOUT,
  HUD_LAYOUT,
  getCardSlotRect,
  pointInRect,
  type GridCoord,
  type Rect,
  type WorldPoint
} from './viewport';

export interface PlacedPreviewUnit {
  row: number;
  col: number;
  card: DefenderCardEntry;
}

export interface PvzRenderInput {
  timeSec: number;
  content: ContentBundle;
  resource: number;
  speedMultiplier: 1 | 2;
  selectedCardId: string | null;
  shovelActive: boolean;
  placedUnits: readonly PlacedPreviewUnit[];
  hoverWorld: WorldPoint | null;
  hoverGrid: GridCoord | null;
  waveProgress: number;
  levelName: string;
}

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

function drawWoodenPlaque(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  radius: number,
  hovered = false,
  active = false
): void {
  const grad = ctx.createLinearGradient(rect.x, rect.y, rect.x, rect.y + rect.h);
  if (active) {
    grad.addColorStop(0, '#c28840');
    grad.addColorStop(1, '#85531f');
  } else if (hovered) {
    grad.addColorStop(0, '#b37a3f');
    grad.addColorStop(1, '#78491d');
  } else {
    grad.addColorStop(0, '#9e6833');
    grad.addColorStop(1, '#683f18');
  }

  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  fillRoundedRect(ctx, rect.x + 2, rect.y + 4, rect.w, rect.h, radius);

  ctx.fillStyle = grad;
  fillRoundedRect(ctx, rect.x, rect.y, rect.w, rect.h, radius);

  ctx.lineWidth = 4;
  ctx.strokeStyle = active ? '#fde047' : '#3d2108';
  strokeRoundedRect(ctx, rect.x, rect.y, rect.w, rect.h, radius);

  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255, 224, 178, 0.28)';
  strokeRoundedRect(
    ctx,
    rect.x + 3,
    rect.y + 3,
    rect.w - 6,
    rect.h - 6,
    Math.max(4, radius - 3)
  );
}

function drawCuteOcToken(
  ctx: CanvasRenderingContext2D,
  card: DefenderCardEntry,
  size: number,
  imageCache: AssetImageCache
): void {
  const assetState = imageCache.get(card.oc.artwork);
  if (assetState.status === 'loaded') {
    ctx.drawImage(assetState.image, -size / 2, -size / 2, size, size);
    return;
  }

  // Stylized chibi dragon/creature token when artwork is absent
  const r = size * 0.41;

  // Little horns / ears
  ctx.fillStyle = '#fde047';
  ctx.strokeStyle = '#3f2610';
  ctx.lineWidth = 2.5;
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(dir * r * 0.35, -r * 0.72);
    ctx.lineTo(dir * r * 0.78, -r * 1.15);
    ctx.lineTo(dir * r * 0.8, -r * 0.45);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Main rounded body
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = card.oc.themeColor;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#2b1a09';
  ctx.stroke();

  // Top highlight
  ctx.beginPath();
  ctx.ellipse(-r * 0.22, -r * 0.38, r * 0.44, r * 0.2, -0.35, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.fill();

  // Cute eyes
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(dir * r * 0.32, -r * 0.08, r * 0.19, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(dir * r * 0.35, -r * 0.08, r * 0.1, 0, Math.PI * 2);
    ctx.fillStyle = '#1e293b';
    ctx.fill();
  }

  // Archetype badge pip
  const badgeColor =
    card.form.archetype === 'producer'
      ? '#facc15'
      : card.form.archetype === 'blocker'
        ? '#94a3b8'
        : '#38bdf8';
  ctx.beginPath();
  ctx.arc(0, r * 0.45, r * 0.22, 0, Math.PI * 2);
  ctx.fillStyle = badgeColor;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#1e293b';
  ctx.stroke();
}

function drawShovelIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale = 1
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.65);
  ctx.scale(scale, scale);

  // Wooden handle
  ctx.fillStyle = '#b45309';
  ctx.strokeStyle = '#291505';
  ctx.lineWidth = 2.5;
  fillRoundedRect(ctx, -4, -26, 8, 34, 3);
  strokeRoundedRect(ctx, -4, -26, 8, 34, 3);

  // Handle grip
  ctx.fillStyle = '#78350f';
  fillRoundedRect(ctx, -9, -31, 18, 7, 3);
  strokeRoundedRect(ctx, -9, -31, 18, 7, 3);

  // Metal scoop
  ctx.beginPath();
  ctx.moveTo(-13, 8);
  ctx.lineTo(13, 8);
  ctx.lineTo(10, 26);
  ctx.quadraticCurveTo(0, 34, -10, 26);
  ctx.closePath();
  ctx.fillStyle = '#cbd5e1';
  ctx.fill();
  ctx.strokeStyle = '#334155';
  ctx.stroke();

  ctx.restore();
}

export class PvzRenderer {
  private readonly imageCache = new AssetImageCache();

  render(
    ctx: CanvasRenderingContext2D,
    dpr: number,
    input: PvzRenderInput
  ): void {
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    this.drawBackyardScene(ctx, input.timeSec);
    this.drawLaneSweepers(ctx);
    this.drawLawnGrid(ctx, input);
    this.drawPreviewUnits(ctx, input);
    this.drawRightRoadEnemyPreview(ctx, input);
    this.drawSeedBankHud(ctx, input);
    this.drawTopRightButtons(ctx, input);
    this.drawWaveProgressBar(ctx, input);
    this.drawHeldCursorItem(ctx, input);

    ctx.restore();
  }

  private drawBackyardScene(ctx: CanvasRenderingContext2D, timeSec: number): void {
    // Sky
    const sky = ctx.createLinearGradient(0, 0, 0, 155);
    sky.addColorStop(0, '#5bb9f5');
    sky.addColorStop(1, '#bce8ff');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, 155);

    // Drifting clouds
    const clouds = [
      { baseX: 280, y: 46, r: 28, speed: 6 },
      { baseX: 820, y: 38, r: 34, speed: 4.5 },
      { baseX: 1220, y: 54, r: 26, speed: 5.5 }
    ];
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    for (const c of clouds) {
      const cx = ((c.baseX + timeSec * c.speed) % (LOGICAL_WIDTH + 200)) - 100;
      ctx.beginPath();
      ctx.arc(cx, c.y, c.r, 0, Math.PI * 2);
      ctx.arc(cx + c.r * 0.9, c.y + 4, c.r * 0.78, 0, Math.PI * 2);
      ctx.arc(cx - c.r * 0.85, c.y + 6, c.r * 0.7, 0, Math.PI * 2);
      ctx.fill();
    }

    // Distant foliage ridge
    ctx.fillStyle = '#3c8c24';
    ctx.beginPath();
    ctx.moveTo(0, 148);
    for (let x = 0; x <= LOGICAL_WIDTH; x += 64) {
      const h = 114 + Math.sin(x * 0.03) * 10;
      ctx.arc(x + 32, h, 36, Math.PI, 0);
    }
    ctx.lineTo(LOGICAL_WIDTH, 155);
    ctx.lineTo(0, 155);
    ctx.closePath();
    ctx.fill();

    // Classic wooden picket fence behind the lawn
    ctx.fillStyle = '#b98249';
    ctx.strokeStyle = '#5c3816';
    ctx.lineWidth = 2;
    ctx.fillRect(0, 128, LOGICAL_WIDTH, 8);
    ctx.strokeRect(0, 128, LOGICAL_WIDTH, 8);
    for (let x = 220; x < 1340; x += 38) {
      ctx.beginPath();
      ctx.moveTo(x, 148);
      ctx.lineTo(x, 114);
      ctx.lineTo(x + 12, 102);
      ctx.lineTo(x + 24, 114);
      ctx.lineTo(x + 24, 148);
      ctx.closePath();
      ctx.fillStyle = '#d49d62';
      ctx.fill();
      ctx.stroke();
    }

    // Main ground base
    const ground = ctx.createLinearGradient(0, 146, 0, LOGICAL_HEIGHT);
    ground.addColorStop(0, '#449828');
    ground.addColorStop(1, '#31761b');
    ctx.fillStyle = ground;
    ctx.fillRect(0, 146, LOGICAL_WIDTH, LOGICAL_HEIGHT - 146);

    // Left stone porch / house defense strip
    const porchGrad = ctx.createLinearGradient(0, 0, 240, 0);
    porchGrad.addColorStop(0, '#8d8373');
    porchGrad.addColorStop(0.82, '#b8ae9c');
    porchGrad.addColorStop(1, '#87673f');
    ctx.fillStyle = porchGrad;
    ctx.fillRect(0, 146, 242, LOGICAL_HEIGHT - 146);

    // Stone paving lines on porch
    ctx.strokeStyle = 'rgba(71, 61, 48, 0.28)';
    ctx.lineWidth = 2;
    for (let y = 160; y < LOGICAL_HEIGHT; y += 66) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(234, y);
      ctx.stroke();
    }
    for (let x = 60; x < 220; x += 68) {
      ctx.beginPath();
      ctx.moveTo(x, 146);
      ctx.lineTo(x, LOGICAL_HEIGHT);
      ctx.stroke();
    }

    // Right approach road (dirt path for incoming clones)
    const roadGrad = ctx.createLinearGradient(1312, 0, LOGICAL_WIDTH, 0);
    roadGrad.addColorStop(0, '#7c653e');
    roadGrad.addColorStop(0.18, '#a08456');
    roadGrad.addColorStop(1, '#846b42');
    ctx.fillStyle = roadGrad;
    ctx.fillRect(1312, 152, LOGICAL_WIDTH - 1312, 676);

    // Subtle pebbles on approach road
    ctx.fillStyle = 'rgba(72, 54, 28, 0.25)';
    for (let i = 0; i < 16; i++) {
      const px = 1345 + ((i * 53) % 220);
      const py = 185 + ((i * 97) % 610);
      ctx.beginPath();
      ctx.ellipse(px, py, 9 + (i % 4) * 3, 5, 0.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Dirt frame around lawn
    ctx.fillStyle = '#75562f';
    fillRoundedRect(ctx, 238, 150, 1084, 680, 14);
  }

  private drawLaneSweepers(ctx: CanvasRenderingContext2D): void {
    const { originY, cellHeight, rows } = DEFAULT_GRID_LAYOUT;
    for (let r = 0; r < rows; r++) {
      const cy = originY + r * cellHeight + cellHeight * 0.56;
      const cx = 178;

      // Ground shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 28, 34, 11, 0, 0, Math.PI * 2);
      ctx.fill();

      // Cart body (Northfield wooden/brass guardian mower)
      ctx.fillStyle = '#dc2626';
      ctx.strokeStyle = '#450a0a';
      ctx.lineWidth = 3;
      fillRoundedRect(ctx, cx - 28, cy - 16, 52, 34, 10);
      strokeRoundedRect(ctx, cx - 28, cy - 16, 52, 34, 10);

      // Handle
      ctx.beginPath();
      ctx.moveTo(cx - 24, cy - 8);
      ctx.lineTo(cx - 42, cy - 30);
      ctx.lineTo(cx - 32, cy - 34);
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#cbd5e1';
      ctx.stroke();

      // Wheels
      for (const wx of [cx - 16, cx + 16]) {
        ctx.beginPath();
        ctx.arc(wx, cy + 20, 10, 0, Math.PI * 2);
        ctx.fillStyle = '#334155';
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = '#0f172a';
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(wx, cy + 20, 4, 0, Math.PI * 2);
        ctx.fillStyle = '#facc15';
        ctx.fill();
      }
    }
  }

  private drawLawnGrid(
    ctx: CanvasRenderingContext2D,
    input: PvzRenderInput
  ): void {
    const { originX, originY, cellWidth, cellHeight, rows, cols } =
      DEFAULT_GRID_LAYOUT;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = originX + c * cellWidth;
        const y = originY + r * cellHeight;
        const isLight = (r + c) % 2 === 0;

        ctx.fillStyle = isLight ? '#65c43f' : '#4fa82c';
        ctx.fillRect(x, y, cellWidth, cellHeight);

        // Subtle inner grass highlights
        ctx.fillStyle = isLight
          ? 'rgba(255, 255, 255, 0.08)'
          : 'rgba(0, 0, 0, 0.05)';
        ctx.fillRect(x + 6, y + 6, cellWidth - 12, 10);

        const isHovered =
          input.hoverGrid &&
          input.hoverGrid.row === r &&
          input.hoverGrid.col === c;

        if (isHovered && input.selectedCardId) {
          ctx.fillStyle = 'rgba(254, 240, 138, 0.25)';
          ctx.fillRect(x, y, cellWidth, cellHeight);
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 3;
          ctx.strokeRect(x + 2, y + 2, cellWidth - 4, cellHeight - 4);
        } else if (isHovered && input.shovelActive) {
          const occupied = input.placedUnits.some(
            (u) => u.row === r && u.col === c
          );
          if (occupied) {
            ctx.fillStyle = 'rgba(239, 68, 68, 0.28)';
            ctx.fillRect(x, y, cellWidth, cellHeight);
            ctx.strokeStyle = '#f87171';
            ctx.lineWidth = 3;
            ctx.strokeRect(x + 2, y + 2, cellWidth - 4, cellHeight - 4);
          }
        }
      }
    }
  }

  private drawPreviewUnits(
    ctx: CanvasRenderingContext2D,
    input: PvzRenderInput
  ): void {
    const { originX, originY, cellWidth, cellHeight } = DEFAULT_GRID_LAYOUT;

    for (const unit of input.placedUnits) {
      const cx = originX + unit.col * cellWidth + cellWidth / 2;
      const cy = originY + unit.row * cellHeight + cellHeight * 0.56;
      const breath = Math.sin(input.timeSec * 3.4 + unit.col + unit.row) * 0.045;

      // Ground shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 38, 34, 11, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(cx, cy + 36);
      ctx.scale(1 - breath * 0.55, 1 + breath);
      ctx.translate(0, -36);
      drawCuteOcToken(ctx, unit.card, 84, this.imageCache);
      ctx.restore();

      // Compact wooden name tag under unit
      ctx.fillStyle = 'rgba(43, 26, 9, 0.78)';
      fillRoundedRect(ctx, cx - 44, cy + 44, 88, 19, 6);
      ctx.fillStyle = '#fef3c7';
      ctx.font = 'bold 11px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(unit.card.oc.name.slice(0, 7), cx, cy + 54);
    }

    // Hover placement ghost (classic PvZ semi-transparent preview)
    if (input.selectedCardId && input.hoverGrid) {
      const { row, col } = input.hoverGrid;
      const occupied = input.placedUnits.some(
        (u) => u.row === row && u.col === col
      );
      const selectedCard = input.content.defenderCardById.get(
        input.selectedCardId
      );
      if (!occupied && selectedCard) {
        const cx = originX + col * cellWidth + cellWidth / 2;
        const cy = originY + row * cellHeight + cellHeight * 0.56;
        ctx.save();
        ctx.globalAlpha = 0.52;
        ctx.translate(cx, cy);
        drawCuteOcToken(ctx, selectedCard, 84, this.imageCache);
        ctx.restore();
      }
    }
  }

  private drawRightRoadEnemyPreview(
    ctx: CanvasRenderingContext2D,
    input: PvzRenderInput
  ): void {
    const protoEntry = Array.from(input.content.clonePrototypeById.values())[0];
    if (!protoEntry) return;

    const { originY, cellHeight } = DEFAULT_GRID_LAYOUT;
    const cx = 1438;
    const cy = originY + 2 * cellHeight + cellHeight * 0.54;
    const wobble = Math.sin(input.timeSec * 3.0) * 0.06;
    const bob = Math.abs(Math.sin(input.timeSec * 3.0)) * 5;

    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 40, 32, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(cx, cy - bob);
    ctx.rotate(wobble);

    const card = input.content.defenderCards.find(
      (c) => c.oc.id === protoEntry.oc.id
    );
    if (card) {
      drawCuteOcToken(ctx, card, 82, this.imageCache);
    }

    // Sample equipment helmet overlay preview
    const eq = Array.from(input.content.equipmentById.values())[0];
    if (eq) {
      ctx.fillStyle = eq.overlayColor;
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-26, -24);
      ctx.lineTo(-18, -56);
      ctx.lineTo(18, -56);
      ctx.lineTo(26, -24);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();

    ctx.fillStyle = 'rgba(69, 10, 10, 0.82)';
    fillRoundedRect(ctx, cx - 54, cy + 44, 108, 20, 6);
    ctx.fillStyle = '#fee2e2';
    ctx.font = 'bold 11px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(protoEntry.prototype.displayName.slice(0, 9), cx, cy + 54);
  }

  private drawSeedBankHud(
    ctx: CanvasRenderingContext2D,
    input: PvzRenderInput
  ): void {
    drawWoodenPlaque(ctx, HUD_LAYOUT.seedBank, 14, false, false);

    // Sun / Energy counter slot
    const sunRect = HUD_LAYOUT.sunCounter;
    ctx.fillStyle = '#4e2b0d';
    fillRoundedRect(ctx, sunRect.x, sunRect.y, sunRect.w, sunRect.h, 10);

    // Glowing orb icon
    const orbX = sunRect.x + sunRect.w / 2;
    const orbY = sunRect.y + 34;
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(orbX, orbY, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#ca8a04';
    ctx.stroke();
    ctx.fillStyle = '#fef9c3';
    ctx.beginPath();
    ctx.arc(orbX - 6, orbY - 6, 7, 0, Math.PI * 2);
    ctx.fill();

    // Cream number box
    ctx.fillStyle = '#fef6d8';
    fillRoundedRect(ctx, sunRect.x + 8, sunRect.y + 64, sunRect.w - 16, 26, 6);
    ctx.fillStyle = '#291707';
    ctx.font = '900 20px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(input.resource), orbX, sunRect.y + 78);

    // 8 Seed Packet Slots
    for (let i = 0; i < HUD_LAYOUT.cardSlotCount; i++) {
      const slot = getCardSlotRect(i);
      const card = input.content.defenderCards[i];

      if (!card) {
        ctx.fillStyle = 'rgba(42, 22, 7, 0.55)';
        fillRoundedRect(ctx, slot.x, slot.y, slot.w, slot.h, 8);
        ctx.strokeStyle = 'rgba(30, 15, 4, 0.65)';
        ctx.lineWidth = 2;
        strokeRoundedRect(ctx, slot.x, slot.y, slot.w, slot.h, 8);
        continue;
      }

      const isSelected = input.selectedCardId === card.cardId;
      const isHovered =
        input.hoverWorld !== null && pointInRect(input.hoverWorld, slot);
      const yOffset = isSelected ? -4 : isHovered ? -2 : 0;
      const canAfford = input.resource >= card.form.cost;

      // Card base
      ctx.fillStyle = canAfford ? '#fef7dc' : '#b8b2a2';
      fillRoundedRect(ctx, slot.x, slot.y + yOffset, slot.w, slot.h, 8);

      // Inner artwork backdrop
      ctx.fillStyle = canAfford ? '#d9f2c7' : '#9ca3af';
      fillRoundedRect(
        ctx,
        slot.x + 5,
        slot.y + yOffset + 6,
        slot.w - 10,
        slot.h - 32,
        6
      );

      // Miniature OC token
      ctx.save();
      ctx.translate(slot.x + slot.w / 2, slot.y + yOffset + 39);
      if (!canAfford) ctx.globalAlpha = 0.65;
      drawCuteOcToken(ctx, card, 52, this.imageCache);
      ctx.restore();

      // Cost footer strip
      ctx.fillStyle = '#fffbeb';
      fillRoundedRect(
        ctx,
        slot.x + 6,
        slot.y + yOffset + slot.h - 24,
        slot.w - 12,
        18,
        4
      );
      ctx.fillStyle = canAfford ? '#1c1917' : '#7f1d1d';
      ctx.font = 'bold 14px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        String(card.form.cost),
        slot.x + slot.w / 2,
        slot.y + yOffset + slot.h - 14
      );

      // Card border
      ctx.lineWidth = isSelected ? 4 : 2.5;
      ctx.strokeStyle = isSelected ? '#4ade80' : '#4a2b10';
      strokeRoundedRect(ctx, slot.x, slot.y + yOffset, slot.w, slot.h, 8);
    }

    // Shovel Slot
    const sh = HUD_LAYOUT.shovelSlot;
    const shovelHovered =
      input.hoverWorld !== null && pointInRect(input.hoverWorld, sh);
    drawWoodenPlaque(ctx, sh, 12, shovelHovered, input.shovelActive);

    ctx.fillStyle = 'rgba(32, 17, 6, 0.72)';
    ctx.beginPath();
    ctx.arc(sh.x + sh.w / 2, sh.y + sh.h / 2, 34, 0, Math.PI * 2);
    ctx.fill();

    if (!input.shovelActive) {
      drawShovelIcon(ctx, sh.x + sh.w / 2, sh.y + sh.h / 2, 1.0);
    }
  }

  private drawTopRightButtons(
    ctx: CanvasRenderingContext2D,
    input: PvzRenderInput
  ): void {
    const speedHovered =
      input.hoverWorld !== null &&
      pointInRect(input.hoverWorld, HUD_LAYOUT.speedButton);
    drawWoodenPlaque(
      ctx,
      HUD_LAYOUT.speedButton,
      10,
      speedHovered,
      input.speedMultiplier === 2
    );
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
    drawWoodenPlaque(ctx, HUD_LAYOUT.menuButton, 10, menuHovered, false);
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
    const barY = 846;
    const barW = 336;
    const barH = 30;

    // Outer frame
    ctx.fillStyle = '#3b2410';
    fillRoundedRect(ctx, barX - 4, barY - 4, barW + 8, barH + 8, 12);
    ctx.fillStyle = '#1f2937';
    fillRoundedRect(ctx, barX, barY, barW, barH, 8);

    // Fill from right to left like classic PvZ
    const clamped = Math.max(0.05, Math.min(1, input.waveProgress));
    const fillW = Math.round(barW * clamped);
    ctx.fillStyle = '#65c938';
    fillRoundedRect(ctx, barX + barW - fillW, barY + 3, fillW, barH - 6, 6);

    // Flag markers
    for (const ratio of [0.5, 0.92]) {
      const fx = barX + barW * (1 - ratio);
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(fx, barY + 6);
      ctx.lineTo(fx, barY - 14);
      ctx.stroke();

      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.moveTo(fx, barY - 14);
      ctx.lineTo(fx + 14, barY - 9);
      ctx.lineTo(fx, barY - 4);
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = '#fef3c7';
    ctx.font = 'bold 13px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(input.levelName, barX - 16, barY + barH / 2);
  }

  private drawHeldCursorItem(
    ctx: CanvasRenderingContext2D,
    input: PvzRenderInput
  ): void {
    if (!input.hoverWorld) return;
    if (input.shovelActive) {
      drawShovelIcon(ctx, input.hoverWorld.x + 8, input.hoverWorld.y - 8, 1.05);
    } else if (input.selectedCardId) {
      const card = input.content.defenderCardById.get(input.selectedCardId);
      if (card) {
        ctx.save();
        ctx.translate(input.hoverWorld.x, input.hoverWorld.y);
        ctx.globalAlpha = 0.85;
        drawCuteOcToken(ctx, card, 64, this.imageCache);
        ctx.restore();
      }
    }
  }
}
