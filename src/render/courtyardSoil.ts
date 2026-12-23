import { DEFAULT_GRID_LAYOUT as grid, LOGICAL_HEIGHT, LOGICAL_WIDTH } from '@/core/constants';
import { createSeededRng } from '@/core/rng';

// Join adjacent closed rows. A single continuous patch of earth has no phantom grid lines.
export function soilBeds(active: readonly number[]) {
  const beds: Array<{ top: number; bottom: number }> = [];
  let start = 0;
  for (let row = 0; row <= grid.rows; row++) {
    if (row < grid.rows && !active.includes(row)) continue;
    if (row > start) beds.push({
      top: grid.originY + start * grid.cellHeight,
      bottom: grid.originY + row * grid.cellHeight
    });
    start = row + 1;
  }
  return beds;
}

const left = grid.originX;
const right = left + grid.cols * grid.cellWidth;
const width = right - left;
const tau = Math.PI * 2;

// A fixed visual seed keeps the scenery still without advancing the simulation RNG.
export function paintCourtyardSoil(active: readonly number[]): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = LOGICAL_WIDTH;
  canvas.height = LOGICAL_HEIGHT;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  // One small noise tile replaces thousands of clipped draw calls at startup.
  const grain = document.createElement('canvas');
  grain.width = 400;
  grain.height = 160;
  const brush = grain.getContext('2d')!;
  const texture = brush.createImageData(grain.width, grain.height);
  const grainRng = createSeededRng(304);
  for (let i = 0; i < texture.data.length; i += 4) {
    const light = grainRng.next() * 145;
    texture.data[i] = 124 + light;
    texture.data[i + 1] = 76 + light;
    texture.data[i + 2] = 33 + light;
    texture.data[i + 3] = 255;
  }
  brush.putImageData(texture, 0, 0);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  for (const { top, bottom } of soilBeds(active)) {
    const { next: rand } = createSeededRng(811 + top);
    const height = bottom - top;
    const between = (a: number, b: number) => a + rand() * (b - a);
    const ellipse = (x: number, y: number, rx: number, ry: number, color: string) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, tau);
      ctx.fill();
    };

    const bed = new Path2D();
    const edge = (x: number, y: number) =>
      2.8 * Math.sin(x / 27 + y) + 1.5 * Math.sin(x / 6 + y * 2) + between(-1.8, 1.8);
    bed.moveTo(left, top + 11);
    bed.quadraticCurveTo(left + 1, top, left + 13, top);
    for (let x = left + 15; x < right - 12; x += 5) bed.lineTo(x, top + edge(x, top));
    bed.quadraticCurveTo(right, top, right, top + 12);
    for (let y = top + 15; y < bottom - 10; y += 6) bed.lineTo(right + edge(y, right), y);
    bed.quadraticCurveTo(right, bottom, right - 14, bottom);
    for (let x = right - 16; x > left + 12; x -= 5) bed.lineTo(x, bottom + edge(x, bottom));
    bed.quadraticCurveTo(left, bottom, left, bottom - 10);
    for (let y = bottom - 12; y > top + 11; y -= 6) bed.lineTo(left + edge(y, left) * 0.5, y);
    bed.closePath();

    ctx.save();
    ctx.clip(bed);
    const field = ctx.createLinearGradient(0, top, 0, bottom);
    field.addColorStop(0, '#885535');
    field.addColorStop(0.07, '#bc8051');
    field.addColorStop(0.4, '#d79e65');
    field.addColorStop(0.88, '#d8a46e');
    field.addColorStop(1, '#be8852');
    ctx.fillStyle = field;
    ctx.fillRect(left - 10, top - 10, width + 20, height + 20);

    for (const scale of [74, 32]) {
      const count = width * height / (scale * scale);
      for (let i = 0; i < count; i++) {
        const x = between(left, right);
        const y = between(top, bottom);
        const r = scale * between(0.5, 1.25);
        const color = rand() < 0.5 ? 'rgba(255,222,156,.12)' : 'rgba(124,63,34,.085)';
        ellipse(x, y, r, r * 0.4, color);
        ellipse(x + r * 0.6, y + r * 0.16, r * 0.73, r * 0.33, color);
      }
    }
    for (const step of [2, 8, 25]) {
      ctx.globalAlpha = step === 2 ? 0.24 : 0.14;
      ctx.drawImage(grain, top % 31, 0, width / (step * 1.5), Math.min(grain.height, height / step),
        left - 10, top - 10, width + 20, height + 20);
    }
    ctx.globalAlpha = 1;

    // Shallow broken seams and groups of pebbles, with light coming from the upper left.
    for (let i = 0; i < height / 16; i++) {
      let x = between(left, right - 72);
      let y = between(top + 8, bottom - 8);
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let j = 0; j < 5; j++) {
        x += between(6, 20);
        y += between(-7, 7);
        ctx.lineTo(x, y);
        if (j === 2) {
          ctx.lineTo(x - 5, y + 9);
          ctx.moveTo(x, y);
        }
      }
      ctx.strokeStyle = '#99572b66';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    for (let i = 0; i < height * 0.37; i++) {
      const x = between(left + 4, right - 5);
      const y = between(top + 4, bottom - 3);
      const r = 1.6 + 8 * rand() ** 3;
      const stone = rand() < 0.22;
      ellipse(x + 2, y + 1.5, r * 1.3, r * 0.49, '#763e234d');
      ellipse(x - r * 1.7, y + 2, r * 0.36, r * 0.23, '#864e2d88');
      ctx.beginPath();
      ctx.moveTo(x - r, y);
      ctx.quadraticCurveTo(x + r * 0.2, y - r * 1.45, x + r, y - r * 0.08);
      ctx.bezierCurveTo(x + 1.4 * r, y + r * 0.42, x - 1.2 * r, y + r * 0.55, x - r, y);
      ctx.fillStyle = stone ? '#b9a283' : '#b5794b';
      ctx.fill();
      ctx.lineWidth = Math.min(1.5, r * 0.24);
      ctx.strokeStyle = stone ? '#674d39b0' : '#8e552d94';
      ctx.stroke();
      ellipse(x - r * 0.1, y - r * 0.27, r * 0.61, r * 0.25, stone ? '#f6e7c7b3' : '#efbb7ba6');
    }
    ctx.restore();

    ctx.strokeStyle = '#70451fb0';
    ctx.lineWidth = 2.2;
    ctx.stroke(bed);
    // Let the turf overlap the lip. Tufts are clustered rather than tiled by cell.
    for (const y of [top, bottom]) {
      for (let i = 0; i < 70; i++) {
        const x = between(left + 8, right - 8);
        const base = y + edge(x, y) + 2;
        for (let j = -1; j <= 1; j++) {
          const bx = x + j * 3;
          const h = between(4, 14);
          ctx.beginPath();
          ctx.moveTo(bx - 2, base);
          ctx.quadraticCurveTo(bx, base - h * 0.72, bx + j * 7 + 2, base - h);
          ctx.lineTo(bx + 2, base);
          ctx.fillStyle = ['#698336', '#92a641', '#afbd56'][j + 1]!;
          ctx.fill();
        }
      }
    }
  }
  return canvas;
}
