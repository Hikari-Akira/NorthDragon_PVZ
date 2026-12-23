import { DEFAULT_GRID_LAYOUT as grid, FIXED_TICK_RATE, secondsToTicks } from '@/core/constants';
import type { PvzRenderInput } from './pvzRenderer';
import { getCardSlotRect, pointInRect } from './viewport';

const top = grid.originY + 2 * grid.cellHeight;
const bottom = top + grid.cellHeight;
const width = grid.cols * grid.cellWidth;
const left = grid.originX;

// The strip always uses the exact source row and column boundaries of the full lawn.
function sodOutline() {
  const path = new Path2D();
  path.moveTo(left, top);
  for (let x = 0; x < width; x += 6) {
    const h = Math.sin(x * 0.07) * 2;
    path.lineTo(left + x, top + h);
    path.lineTo(left + x + 2, top + h - (x * 7 % 11) * 0.44);
  }
  path.lineTo(left + width, top);
  path.lineTo(left + width, bottom);
  for (let x = width; x > 0; x -= 6) {
    path.lineTo(left + x, bottom + 1.5 * Math.cos(x * 0.1));
    path.lineTo(left + x - 3, bottom - (x % 7) * 0.55);
  }
  path.closePath();
  return path;
}

let turf: Path2D | undefined;

export function drawOpeningLawn(ctx: CanvasRenderingContext2D, lawn: HTMLImageElement, input: PvzRenderInput) {
  turf ??= sodOutline();
  // A gesture immediately completes the short reveal, so every cell is usable from tick zero.
  const t = input.cleared || input.selectedCardId || input.placedUnits.length || input.shovelActive ? 1 : Math.min(1, input.timeSec / 1.05);
  const edge = left + width * (1 - (1 - t) ** 2);
  ctx.save();
  ctx.beginPath();
  ctx.rect(left - 4, top - 16, edge - left + 4, grid.cellHeight + 36);
  ctx.clip();
  ctx.translate(0, 8);
  ctx.fillStyle = '#804725';
  ctx.fill(turf);
  ctx.translate(0, -4);
  ctx.fillStyle = '#65812e';
  ctx.fill(turf);
  ctx.translate(0, -4);
  ctx.clip(turf);
  ctx.drawImage(lawn, 0, 0, 1600, 900);
  const shade = ctx.createLinearGradient(0, top, 0, bottom);
  shade.addColorStop(0, 'rgba(255,249,118,.26)');
  shade.addColorStop(0.6, 'rgba(167,224,40,.12)');
  shade.addColorStop(1, 'rgba(55,116,8,.35)');
  ctx.fillStyle = shade;
  ctx.fillRect(left, top - 10, width, grid.cellHeight + 20);
  ctx.restore();
  if (t >= 1) return;

  ctx.save();
  ctx.translate(edge, top);
  const r = (1 - t) * 23 + 12;
  const roll = ctx.createLinearGradient(-r, 0, r, 0);
  roll.addColorStop(0, '#557822');
  roll.addColorStop(0.4, '#c7e569');
  roll.addColorStop(1, '#719330');
  ctx.fillStyle = roll;
  ctx.strokeStyle = '#4d6324';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(-r, -9, 2 * r, grid.cellHeight + 14, 9);
  ctx.fill();
  ctx.stroke();
  ctx.translate(0, grid.cellHeight);
  ctx.scale(1, 0.55);
  ctx.fillStyle = '#af713f';
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.rotate(edge / 30);
  ctx.strokeStyle = '#593d23';
  ctx.beginPath();
  for (let i = 0; i < 53; i++) {
    const radius = r * i / 55;
    ctx.lineTo(Math.cos(i / 4) * radius, Math.sin(i / 4) * radius);
  }
  ctx.stroke();
  ctx.restore();
}

export type CastPose = 'prepare' | 'release' | 'rest';

// Anchor the anticipation and follow-through to simulation ticks, even at 2x or while paused.
export function castPose(ticksUntilShot: number, intervalSec: number, hasTarget: boolean): CastPose {
  const elapsed = secondsToTicks(intervalSec) - ticksUntilShot;
  if (elapsed >= 0 && elapsed < 8) return 'release';
  return hasTarget && ticksUntilShot > 0 && ticksUntilShot <= 9 ? 'prepare' : 'rest';
}

type Tip = { text: string; focus?: 'slot' | 'grass' | 'coin' | 'entry'; urgent?: boolean };

export function firstTip(input: PvzRenderInput): Tip | null {
  const card = input.cards?.[0];
  if (!card || input.status === 'won' || input.status === 'lost') return null;
  const count = input.placedUnits.length;
  const stage = input.spawnedCount ?? 0;
  const missing = card.form.cost - input.resource;
  const cd = input.cooldownTicks?.[card.cardId] ?? 0;
  const wait = (input.nextSpawn?.ticksLeft ?? Infinity) / FIXED_TICK_RATE;
  const enemy = input.previewClones.length > 0;
  // Urgent wave warnings always stay visible during card/shovel use and replay, without clearing selection.
  if (input.waveState?.finalWaveWarning) return { text: '最后一波即将来袭！', urgent: true, focus: 'entry' };
  if (input.waveState?.approachingWave) return { text: '一大波敌人正在接近！', urgent: true, focus: 'entry' };
  if (input.shovelActive) return { text: '点己方射手撤回，返还一半 GP。右键取消' };
  if (input.selectedCardId) {
    if (input.cleared) return null;
    const cell = input.hoverGrid;
    if (cell && input.placedUnits.some(unit => unit.col === cell.col)) return { text: '这里已有射手，换一格吧' };
    return { text: count ? '点草皮上的空格，再放一名射手' : '点草皮放下伊斯塔，靠左能多打几次', focus: 'grass' };
  }
  if (input.feedbackKind === 'cooldown' && cd) return { text: '卡片还要 ' + Math.ceil(cd / FIXED_TICK_RATE) + ' 秒' };
  if (input.feedbackKind === 'insufficient' && missing > 0) return { text: '还差 ' + missing + ' GP，划过金币就能拾取', focus: 'coin' };
  if (input.guardAvailable && !input.guardAvailable.some(Boolean)) return { text: '守卫已经出动，别让敌人再靠近庭院', urgent: true };
  if (input.cleared) return null;
  if (!count && !cd && missing <= 0) return { text: '点击左上角的伊斯塔卡片', focus: 'slot' };
  if (!cd && missing <= 0 && count === 1) return { text: '金币够了，再部署一名射手吧', focus: 'slot' };
  if (input.status === 'paused') return null;
  if (count < 2 && input.resource === 0 && input.drops?.length) return { text: '鼠标划过金币即可拾取', focus: 'coin' };
  if (!stage && wait <= 2.4) return { text: '敌人从右边来，伊斯塔会自动攻击', focus: 'entry' };
  if (count && stage >= 1 && !enemy && !input.waveState?.finalWaveStarted) return { text: '敌人已击退，趁空档再补防吧' };
  if (input.hoverWorld && pointInRect(input.hoverWorld, getCardSlotRect(0))) {
    return { text: '伊斯塔  ·  向右发射冰晶，攻击最近的敌人' };
  }
  return null;
}

// A small moving pointer indicates a suggestion only. It never intercepts input.
function arrow(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, time: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.translate(0, Math.sin(time * 7) * 6);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-21, -23);
  ctx.lineTo(-9, -23);
  ctx.lineTo(-9, -44);
  ctx.lineTo(9, -44);
  ctx.lineTo(9, -23);
  ctx.lineTo(21, -23);
  ctx.closePath();
  ctx.strokeStyle = '#66340f';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.fillStyle = '#ffcd30';
  ctx.fill();
  ctx.strokeStyle = '#fff2a5';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

export function drawFirstGuide(ctx: CanvasRenderingContext2D, input: PvzRenderInput) {
  const tip = firstTip(input);
  const t = input.timeSec;
  const intro = !input.cleared && t < 1.15 && !input.selectedCardId && !input.placedUnits.length && !input.shovelActive;
  if (!tip && !intro) return;
  ctx.save();
  if (tip?.focus === 'slot') {
    const slot = getCardSlotRect(0);
    arrow(ctx, slot.x + slot.w / 2, slot.y + slot.h + 18, Math.PI, t);
  } else if (tip?.focus === 'grass' && !input.hoverGrid) {
    let col = 0;
    while (col < grid.cols && input.placedUnits.some(u => u.col === col)) col++;
    if (col < grid.cols) arrow(ctx, left + (col + 0.5) * grid.cellWidth, bottom + 20, Math.PI, t);
  } else if (tip?.focus === 'coin') {
    const coin = input.drops?.[0];
    if (coin) arrow(ctx, coin.x, coin.y - 46, 0, t);
  } else if (tip?.focus === 'entry') {
    arrow(ctx, left + width + 34, (top + bottom) / 2, Math.PI / 2, t);
  }
  const title = intro ? '第一关  ·  ' + input.levelName : tip!.text;
  const large = intro || tip?.urgent;
  ctx.translate(792, 684);
  ctx.font = (large ? '900 36px' : 'bold 26px') + ' "Microsoft YaHei", sans-serif';
  const edge = Math.ceil(ctx.measureText(title).width / 2) + 47;
  const h = large ? 39 : 30;
  ctx.fillStyle = 'rgba(67,33,9,.3)';
  ctx.beginPath();
  ctx.roundRect(-edge, -h + 6, edge * 2, h * 2, 16);
  ctx.fill();
  ctx.fillStyle = tip?.urgent ? '#973732' : '#203e63';
  ctx.strokeStyle = '#502c19';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(-edge, -h, edge * 2, h * 2, 15);
  ctx.fill();
  ctx.stroke();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = '#efd293';
  ctx.beginPath();
  ctx.roundRect(-edge + 4, -h + 4, edge * 2 - 8, h * 2 - 8, 12);
  ctx.stroke();
  for (const x of [edge - 21, 21 - edge]) {
    ctx.save();
    ctx.translate(x, 0);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#83dbfe';
    ctx.fillRect(-6, -6, 12, 12);
    ctx.strokeRect(-6, -6, 12, 12);
    ctx.restore();
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff8dc';
  ctx.fillText(title, 0, 1);
  ctx.restore();
}
