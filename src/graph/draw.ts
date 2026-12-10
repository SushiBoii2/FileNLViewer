import type { FileKind } from '../types';

type Ctx = CanvasRenderingContext2D;

export function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function fitText(ctx: Ctx, text: string, maxWidth: number): string {
  if (maxWidth <= 0) return '';
  if (ctx.measureText(text).width <= maxWidth) return text;
  let low = 0;
  let high = text.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (ctx.measureText(`${text.slice(0, mid)}…`).width <= maxWidth) low = mid;
    else high = mid - 1;
  }
  return low > 0 ? `${text.slice(0, low)}…` : '';
}

/** Draw a 16px file-type glyph from vector paths. Coordinates are top-left. */
export function drawKindIcon(
  ctx: Ctx,
  kind: FileKind,
  x: number,
  y: number,
  size: number,
  color: string,
): void {
  const scale = size / 24;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.7;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  switch (kind) {
    case 'folder': {
      ctx.moveTo(3.2, 7);
      ctx.lineTo(3.2, 18.2);
      ctx.quadraticCurveTo(3.2, 20, 5, 20);
      ctx.lineTo(19, 20);
      ctx.quadraticCurveTo(20.8, 20, 20.8, 18.2);
      ctx.lineTo(20.8, 8.8);
      ctx.quadraticCurveTo(20.8, 7, 19, 7);
      ctx.lineTo(12.2, 7);
      ctx.lineTo(10, 4.6);
      ctx.lineTo(5, 4.6);
      ctx.quadraticCurveTo(3.2, 4.6, 3.2, 6.4);
      ctx.closePath();
      ctx.stroke();
      break;
    }
    case 'text':
    case 'other': {
      ctx.moveTo(6, 3.5);
      ctx.lineTo(13, 3.5);
      ctx.lineTo(18.5, 9);
      ctx.lineTo(18.5, 20);
      ctx.quadraticCurveTo(18.5, 20.5, 18, 20.5);
      ctx.lineTo(6, 20.5);
      ctx.quadraticCurveTo(5.5, 20.5, 5.5, 20);
      ctx.lineTo(5.5, 4);
      ctx.quadraticCurveTo(5.5, 3.5, 6, 3.5);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(13, 3.5);
      ctx.lineTo(13, 9);
      ctx.lineTo(18.5, 9);
      ctx.stroke();
      if (kind === 'text') {
        ctx.beginPath();
        ctx.moveTo(8.5, 13);
        ctx.lineTo(15, 13);
        ctx.moveTo(8.5, 16.5);
        ctx.lineTo(15, 16.5);
        ctx.stroke();
      }
      break;
    }
    case 'code': {
      ctx.moveTo(8, 8);
      ctx.lineTo(4.5, 12);
      ctx.lineTo(8, 16);
      ctx.moveTo(16, 8);
      ctx.lineTo(19.5, 12);
      ctx.lineTo(16, 16);
      ctx.moveTo(13.5, 5.5);
      ctx.lineTo(10.5, 18.5);
      ctx.stroke();
      break;
    }
    case 'image': {
      roundRect(ctx, 3.4, 4.6, 17.2, 14.8, 1.8);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(8.5, 9.5, 1.35, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(4.5, 17);
      ctx.lineTo(9.2, 12.4);
      ctx.quadraticCurveTo(9.8, 11.8, 10.5, 12.4);
      ctx.lineTo(12.7, 14.6);
      ctx.lineTo(15, 12.5);
      ctx.quadraticCurveTo(15.6, 11.9, 16.3, 12.5);
      ctx.lineTo(19.4, 15.5);
      ctx.stroke();
      break;
    }
    case 'video': {
      roundRect(ctx, 2.8, 5.2, 12.8, 13.6, 1.7);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(15.6, 10.3);
      ctx.lineTo(20.6, 7.6);
      ctx.lineTo(20.6, 16.4);
      ctx.lineTo(15.6, 13.7);
      ctx.closePath();
      ctx.stroke();
      break;
    }
    case 'audio': {
      ctx.beginPath();
      ctx.moveTo(9.2, 17.6);
      ctx.lineTo(9.2, 6.4);
      ctx.quadraticCurveTo(9.2, 5.4, 10.1, 5.2);
      ctx.lineTo(18.2, 3.2);
      ctx.quadraticCurveTo(19, 3, 19, 3.9);
      ctx.lineTo(19, 15);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(6.6, 18, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(16.4, 15.4, 2.6, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'archive': {
      roundRect(ctx, 3.4, 4.4, 17.2, 4.4, 1);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(5, 8.8);
      ctx.lineTo(5, 19);
      ctx.lineTo(19, 19);
      ctx.lineTo(19, 8.8);
      ctx.moveTo(9.8, 12.5);
      ctx.lineTo(14.2, 12.5);
      ctx.stroke();
      break;
    }
    default: {
      ctx.moveTo(6, 3.5);
      ctx.lineTo(13, 3.5);
      ctx.lineTo(18.5, 9);
      ctx.lineTo(18.5, 20.5);
      ctx.lineTo(5.5, 20.5);
      ctx.lineTo(5.5, 3.5);
      ctx.stroke();
      break;
    }
  }
  ctx.restore();
}

export function drawChevron(ctx: Ctx, cx: number, cy: number, size: number, expanded: boolean, color: string): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  if (expanded) {
    ctx.moveTo(cx - size / 2, cy - size / 4);
    ctx.lineTo(cx, cy + size / 4);
    ctx.lineTo(cx + size / 2, cy - size / 4);
  } else {
    ctx.moveTo(cx - size / 4, cy - size / 2);
    ctx.lineTo(cx + size / 4, cy);
    ctx.lineTo(cx - size / 4, cy + size / 2);
  }
  ctx.stroke();
  ctx.restore();
}
