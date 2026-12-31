import { trimCanvas } from './util';
import {
  imageHasUsefulAlpha,
  knockOutBackground,
} from './signature-pixels';

export {
  estimatePaperColor,
  imageHasUsefulAlpha,
  knockOutBackground,
  type KnockoutOptions,
} from './signature-pixels';

const MAX_EDGE = 1800;

function fitCanvas(source: CanvasImageSource, sw: number, sh: number): HTMLCanvasElement {
  const scale = Math.min(1, MAX_EDGE / Math.max(sw, sh, 1));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(sw * scale));
  c.height = Math.max(1, Math.round(sh * scale));
  const ctx = c.getContext('2d')!;
  ctx.drawImage(source, 0, 0, c.width, c.height);
  return c;
}

export async function canvasFromFile(file: File): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return fitCanvas(img, img.naturalWidth, img.naturalHeight);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function cloneCanvas(source: HTMLCanvasElement): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = source.width;
  c.height = source.height;
  c.getContext('2d')!.drawImage(source, 0, 0);
  return c;
}

export interface ProcessSignatureOptions {
  removeBackground: boolean;
  threshold: number;
}

/** Produce a PNG data URL ready to stamp onto a page. */
export function processSignatureCanvas(
  source: HTMLCanvasElement,
  opts: ProcessSignatureOptions,
): { src: string; hadAlpha: boolean } | null {
  const canvas = cloneCanvas(source);
  const ctx = canvas.getContext('2d')!;
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const hadAlpha = imageHasUsefulAlpha(image.data);
  if (opts.removeBackground) {
    knockOutBackground(image.data, canvas.width, canvas.height, {
      threshold: opts.threshold,
    });
    ctx.putImageData(image, 0, 0);
  }
  const src = opts.removeBackground || hadAlpha
    ? trimCanvas(canvas)
    : canvas.toDataURL('image/png');
  return src ? { src, hadAlpha } : null;
}
