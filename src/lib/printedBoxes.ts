import type { Geom } from './geom';
import type { FormField } from './types';

export interface PrintedBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

const lumAt = (data: Uint8ClampedArray, w: number, x: number, y: number) => {
  const i = (y * w + x) * 4;
  return 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
};

const dark = (data: Uint8ClampedArray, w: number, h: number, x: number, y: number) =>
  x >= 0 && y >= 0 && x < w && y < h && lumAt(data, w, x, y) < 110;

/** Find small hollow squares printed on the page, in PDF user space.
 *  Used when a form draws its checkboxes instead of exposing widgets. */
export function findPrintedSquares(
  canvas: HTMLCanvasElement,
  geom: Geom,
): PrintedBox[] {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || !canvas.width || !canvas.height) return [];
  const dpr = canvas.width / Math.max(1, geom.cw);
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return findPrintedSquaresFromImage(img.data, img.width, img.height, dpr, geom);
}

export function findPrintedSquaresFromImage(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  dpr: number,
  geom: Geom,
): PrintedBox[] {

  const min = Math.max(7, Math.round(7 * geom.scale * dpr));
  const max = Math.max(min + 2, Math.round(18 * geom.scale * dpr));
  const found: PrintedBox[] = [];

  const isSquare = (x: number, y: number, s: number) => {
    if (x + s >= width || y + s >= height) return false;
    let edge = 0;
    let edgeNeed = 0;
    let inner = 0;
    let innerNeed = 0;
    for (let i = 0; i <= s; i++) {
      edgeNeed += 4;
      if (dark(data, width, height, x + i, y)) edge++;
      if (dark(data, width, height, x + i, y + s)) edge++;
      if (dark(data, width, height, x, y + i)) edge++;
      if (dark(data, width, height, x + s, y + i)) edge++;
    }
    const inset = Math.max(2, Math.round(s * 0.28));
    for (let yy = y + inset; yy <= y + s - inset; yy++) {
      for (let xx = x + inset; xx <= x + s - inset; xx++) {
        innerNeed++;
        if (dark(data, width, height, xx, yy)) inner++;
      }
    }
    if (edge / edgeNeed < 0.62) return false;
    if (innerNeed && inner / innerNeed > 0.22) return false;
    return true;
  };

  const step = Math.max(1, Math.round(dpr));
  for (let y = 1; y < height - min; y += step) {
    for (let x = 1; x < width - min; x += step) {
      if (!dark(data, width, height, x, y)) continue;
      if (dark(data, width, height, x - 1, y) || dark(data, width, height, x, y - 1))
        continue;
      let hit = 0;
      for (let s = min; s <= max; s++) {
        if (isSquare(x, y, s)) {
          hit = s;
          break;
        }
      }
      if (!hit) continue;
      const vx = x / dpr;
      const vy = y / dpr;
      const vs = hit / dpr;
      const a = geom.vp.convertToPdfPoint(vx, vy + vs);
      const b = geom.vp.convertToPdfPoint(vx + vs, vy);
      const box = {
        x: Math.min(a[0], b[0]),
        y: Math.min(a[1], b[1]),
        w: Math.abs(b[0] - a[0]),
        h: Math.abs(b[1] - a[1]),
      };
      if (box.w < 6 || box.h < 6) continue;
      const dup = found.some(
        (o) => Math.hypot(o.x - box.x, o.y - box.y) < 3 && Math.abs(o.w - box.w) < 3,
      );
      if (!dup) found.push(box);
      x += hit;
    }
  }
  return found;
}

export function boxesNotCoveredByFields(
  boxes: PrintedBox[],
  fields: FormField[],
): PrintedBox[] {
  return boxes.filter(
    (b) =>
      !fields.some((f) => {
        const cx = b.x + b.w / 2;
        const cy = b.y + b.h / 2;
        return cx >= f.x - 2 && cx <= f.x + f.w + 2 && cy >= f.y - 2 && cy <= f.y + f.h + 2;
      }),
  );
}
