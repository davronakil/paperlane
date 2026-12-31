import type { FormField } from './types';

/** Axis-aligned text run in PDF user space. `y` is the baseline. */
export interface TextBox {
  str: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LabelHit {
  name: string;
  type: 'checkbox' | 'radio';
  exportValue?: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

const overlapsY = (a: { y: number; h: number }, b: { y: number; h: number }) => {
  const mid = b.y + b.h * 0.35;
  const cy = a.y + a.h / 2;
  return Math.abs(mid - cy) <= Math.max(a.h, b.h, 8) * 0.95;
};

/** Horizontal gap between a widget and a text run. Infinity when they overlap. */
function gap(field: { x: number; w: number }, text: TextBox): number {
  const right = field.x + field.w;
  if (text.x >= right - 3) return text.x - right;
  if (text.x + text.w <= field.x + 3) return field.x - (text.x + text.w);
  return Infinity;
}

/** Pair each checkbox/radio with nearby caption text so a click on the
 *  words toggles the control. Each run is given to the nearest control on
 *  its row, so a row of radios does not share one giant hit target. */
export function labelHitsFor(
  fields: FormField[],
  texts: TextBox[],
): LabelHit[] {
  const toggles = fields.filter(
    (f) => (f.type === 'checkbox' || f.type === 'radio') && !f.readOnly,
  );
  const grouped = new Map<FormField, TextBox[]>();

  for (const text of texts) {
    if (!text.str.trim()) continue;
    let best: FormField | null = null;
    let bestGap = 48;
    for (const field of toggles) {
      if (!overlapsY(field, text)) continue;
      const g = gap(field, text);
      if (g < bestGap) {
        bestGap = g;
        best = field;
      }
    }
    if (!best) continue;
    const list = grouped.get(best) ?? [];
    list.push(text);
    grouped.set(best, list);
  }

  const hits: LabelHit[] = [];
  for (const field of toggles) {
    const chosen = grouped.get(field);
    if (!chosen?.length) continue;
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const t of chosen) {
      x0 = Math.min(x0, t.x);
      y0 = Math.min(y0, t.y);
      x1 = Math.max(x1, t.x + t.w);
      y1 = Math.max(y1, t.y + t.h);
    }
    hits.push({
      name: field.name,
      type: field.type as 'checkbox' | 'radio',
      exportValue: field.exportValue,
      x: x0,
      y: y0,
      w: Math.max(8, x1 - x0),
      h: Math.max(field.h, y1 - y0),
    });
  }
  return hits;
}

export function textBoxesFromPdfItems(items: unknown[]): TextBox[] {
  const out: TextBox[] = [];
  for (const raw of items) {
    const item = raw as {
      str?: string;
      transform?: number[];
      width?: number;
      height?: number;
    };
    if (!item?.str?.trim() || !item.transform) continue;
    const t = item.transform;
    const h = Math.hypot(t[2], t[3]) || item.height || 10;
    out.push({
      str: item.str,
      x: t[4],
      y: t[5],
      w: item.width ?? 0,
      h,
    });
  }
  return out;
}
