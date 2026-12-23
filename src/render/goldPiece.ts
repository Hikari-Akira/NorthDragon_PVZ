// One die design at all scales: bevelled brass, a chased border and an inset crystal.
export function drawGoldPiece(
  ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, phase = 0
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(radius / 32, radius / 32);
  const disc = (cy: number, r: number, fill: string | CanvasGradient, stroke: string, w: number) => {
    ctx.beginPath();
    ctx.arc(0, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = w;
    ctx.stroke();
  };

  const gold = ctx.createLinearGradient(-16, -28, 12, 22);
  gold.addColorStop(0, '#fffaa9');
  gold.addColorStop(0.34, '#ffde52');
  gold.addColorStop(0.55, '#ed9317');
  gold.addColorStop(0.87, '#ffd54a');
  gold.addColorStop(1, '#f8990b');
  disc(2, 28, '#b5630a', '#582e10', 3);
  disc(-2, 28, gold, '#69380e', 2.4);
  disc(-2, 25.5, gold, '#fff4a0', 1.8);
  disc(-1, 20, '#ffea75', '#d98a0e', 1.5);
  disc(-2.5, 18.5, gold, '#965112', 2);
  ctx.translate(0, -2);
  ctx.fillStyle = '#a75c0f';
  for (let i = 0; i < 16; i++) {
    ctx.beginPath();
    ctx.arc(0, 22.6, 1.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(Math.PI / 8);
  }
  ctx.beginPath();
  ctx.moveTo(0, -15);
  ctx.lineTo(10.5, -1);
  ctx.lineTo(0, 15);
  ctx.lineTo(-10.5, 1);
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#fff3a1';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.strokeStyle = '#8b470c';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = '#bb6107';
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, -12);
  ctx.lineTo(0, 11);
  ctx.lineTo(-8, 0);
  ctx.closePath();
  ctx.fillStyle = '#ffec87';
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, -12);
  ctx.lineTo(8, -1);
  ctx.lineTo(0, 2);
  ctx.closePath();
  ctx.fillStyle = '#ffa917';
  ctx.fill();

  const glint = 0.25 + 0.75 * Math.pow(Math.max(0, Math.cos(phase)), 5);
  ctx.translate(18, -18);
  ctx.scale(glint, glint);
  ctx.fillStyle = '#fffde6';
  ctx.beginPath();
  ctx.moveTo(0, -12);
  for (let i = 0; i < 4; i++) {
    ctx.quadraticCurveTo(1.5, -1.5, 12, 0);
    ctx.rotate(Math.PI / 2);
  }
  ctx.fill();
  ctx.restore();
}
