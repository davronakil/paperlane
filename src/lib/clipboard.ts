import type { Anno, Pt } from './types';

const newId = () =>
  Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

/** How far each successive paste is nudged, in PDF points. */
export const PASTE_NUDGE = 12;

export function cloneAnno(a: Anno): Anno {
  const copy = structuredClone(a);
  copy.id = newId();
  copy.createdAt = Date.now();
  return copy;
}

export function translateAnno(a: Anno, dx: number, dy: number): Anno {
  switch (a.kind) {
    case 'highlight':
    case 'underline':
    case 'strike':
      return {
        ...a,
        rects: a.rects.map((r) => ({ ...r, x: r.x + dx, y: r.y + dy })),
      };
    case 'ink':
      return {
        ...a,
        paths: a.paths.map((path) =>
          path.map((p) => ({ x: p.x + dx, y: p.y + dy })),
        ),
      };
    case 'rect':
    case 'ellipse':
    case 'line':
    case 'arrow':
      return { ...a, x1: a.x1 + dx, y1: a.y1 + dy, x2: a.x2 + dx, y2: a.y2 + dy };
    case 'text':
    case 'note':
    case 'image':
    case 'check':
      return { ...a, x: a.x + dx, y: a.y + dy };
  }
}

export function annoBounds(a: Anno): { x: number; y: number; w: number; h: number } {
  switch (a.kind) {
    case 'highlight':
    case 'underline':
    case 'strike': {
      if (!a.rects.length) return { x: 0, y: 0, w: 0, h: 0 };
      let x0 = Infinity,
        y0 = Infinity,
        x1 = -Infinity,
        y1 = -Infinity;
      for (const r of a.rects) {
        x0 = Math.min(x0, r.x);
        y0 = Math.min(y0, r.y);
        x1 = Math.max(x1, r.x + r.w);
        y1 = Math.max(y1, r.y + r.h);
      }
      return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }
    case 'ink': {
      const pts: Pt[] = a.paths.flat();
      if (!pts.length) return { x: 0, y: 0, w: 0, h: 0 };
      let x0 = Infinity,
        y0 = Infinity,
        x1 = -Infinity,
        y1 = -Infinity;
      for (const p of pts) {
        x0 = Math.min(x0, p.x);
        y0 = Math.min(y0, p.y);
        x1 = Math.max(x1, p.x);
        y1 = Math.max(y1, p.y);
      }
      const pad = a.width;
      return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + pad * 2, h: y1 - y0 + pad * 2 };
    }
    case 'rect':
    case 'ellipse':
    case 'line':
    case 'arrow': {
      const x = Math.min(a.x1, a.x2);
      const y = Math.min(a.y1, a.y2);
      return { x, y, w: Math.abs(a.x2 - a.x1), h: Math.abs(a.y2 - a.y1) };
    }
    case 'note':
      return { x: a.x, y: a.y, w: 22, h: 22 };
    case 'text':
    case 'image':
    case 'check':
      return { x: a.x, y: a.y, w: a.w, h: a.h };
  }
}

/** Shift the annotation so its bounds stay on the page when they fit. */
export function clampAnnoToPage(a: Anno, pageW: number, pageH: number): Anno {
  const b = annoBounds(a);
  let dx = 0;
  let dy = 0;
  if (b.w <= pageW) {
    if (b.x < 0) dx = -b.x;
    else if (b.x + b.w > pageW) dx = pageW - (b.x + b.w);
  }
  if (b.h <= pageH) {
    if (b.y < 0) dy = -b.y;
    else if (b.y + b.h > pageH) dy = pageH - (b.y + b.h);
  }
  return dx || dy ? translateAnno(a, dx, dy) : a;
}

export function duplicateAnno(
  src: Anno,
  opts: { page: number; nudge: number; pageW?: number; pageH?: number },
): Anno {
  const copy = cloneAnno(src);
  copy.page = opts.page;
  const n = Math.max(1, opts.nudge);
  let placed = translateAnno(copy, PASTE_NUDGE * n, -PASTE_NUDGE * n);
  if (opts.pageW && opts.pageH) placed = clampAnnoToPage(placed, opts.pageW, opts.pageH);
  return placed;
}

const TEXT_INPUT_TYPES = new Set([
  '',
  'text',
  'password',
  'search',
  'email',
  'url',
  'tel',
  'number',
]);

/** True when the event is aimed at a field where native copy/paste must win. */
export function isTypingTarget(target: EventTarget | null): boolean {
  const el = asElement(target);
  if (!el) return false;
  if (el.isContentEditable) return true;
  const field = el.closest('input, textarea, select, [contenteditable="true"]');
  if (!field) return false;
  if (field instanceof HTMLTextAreaElement || field instanceof HTMLSelectElement) return true;
  if (field instanceof HTMLInputElement) {
    return TEXT_INPUT_TYPES.has((field.type || 'text').toLowerCase());
  }
  return (field as HTMLElement).isContentEditable;
}

export function isTypingNow(eventTarget?: EventTarget | null): boolean {
  if (isTypingTarget(eventTarget ?? null)) return true;
  if (typeof document === 'undefined') return false;
  return isTypingTarget(document.activeElement);
}

export function hasDomTextSelection(): boolean {
  if (typeof window === 'undefined') return false;
  const sel = window.getSelection();
  return !!sel && !sel.isCollapsed && sel.toString().trim().length > 0;
}

function asElement(target: EventTarget | null): HTMLElement | null {
  if (!target) return null;
  if (target instanceof HTMLElement) return target;
  if (target instanceof Node) return target.parentElement;
  return null;
}
