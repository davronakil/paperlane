/** Pixel-level signature cleanup. Kept free of DOM imports so it can be
 *  unit-tested under Node. */

export interface KnockoutOptions {
  /** 0–100. Higher values treat more of the paper as background. */
  threshold?: number;
}

const DEFAULT_THRESHOLD = 72;

const lum = (r: number, g: number, b: number) =>
  0.2126 * r + 0.7152 * g + 0.0722 * b;

const dist = (
  r: number,
  g: number,
  b: number,
  br: number,
  bg: number,
  bb: number,
) => Math.hypot(r - br, g - bg, b - bb);

/** True when a useful share of pixels are already translucent. */
export function imageHasUsefulAlpha(data: Uint8ClampedArray): boolean {
  let translucent = 0;
  const n = data.length / 4;
  if (!n) return false;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 240) translucent++;
  }
  return translucent / n > 0.04;
}

function median(values: number[]): number {
  if (!values.length) return 255;
  const s = values.slice().sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

/** Estimate the paper colour from light pixels around the border. */
export function estimatePaperColor(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): { r: number; g: number; b: number } {
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  const consider = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    if (data[i + 3] < 16) return;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    if (lum(r, g, b) < 140) return;
    rs.push(r);
    gs.push(g);
    bs.push(b);
  };
  const band = Math.max(1, Math.round(Math.min(width, height) * 0.04));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x < band || y < band || x >= width - band || y >= height - band)
        consider(x, y);
    }
  }
  if (rs.length < 8) return { r: 255, g: 255, b: 255 };
  return { r: median(rs), g: median(gs), b: median(bs) };
}

/** Knock paper-coloured pixels out of a signature scan, in place. Ink stays
 *  opaque; anti-aliased edges keep a partial alpha so the stroke stays smooth. */
export function knockOutBackground(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  options: KnockoutOptions = {},
): void {
  const threshold = Math.min(100, Math.max(0, options.threshold ?? DEFAULT_THRESHOLD));
  const paper = estimatePaperColor(data, width, height);
  const paperLum = lum(paper.r, paper.g, paper.b);
  // Distance from paper, in 0–441 RGB space. Higher threshold → larger cut.
  const hard = 14 + threshold * 0.42;
  const soft = hard + 28;

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a === 0) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const d = dist(r, g, b, paper.r, paper.g, paper.b);
    const darkness = paperLum <= 1 ? 0 : (paperLum - lum(r, g, b)) / paperLum;

    let next = a;
    if (d <= hard && darkness < 0.18) {
      next = 0;
    } else if (d < soft && darkness < 0.38) {
      const t = (d - hard) / (soft - hard);
      next = Math.round(a * Math.min(1, Math.max(0, t)));
    }
    data[i + 3] = next;
    if (next === 0) {
      data[i] = 0;
      data[i + 1] = 0;
      data[i + 2] = 0;
    }
  }
}
