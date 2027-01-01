import type { Geom } from './geom';

export interface RegisteredPage {
  el: HTMLDivElement;
  geom: Geom;
}

const handles = new Map<number, RegisteredPage>();

export function registerPageHandle(pageNum: number, handle: RegisteredPage | null) {
  if (handle) handles.set(pageNum, handle);
  else handles.delete(pageNum);
}

export function getPageHandle(pageNum: number): RegisteredPage | undefined {
  return handles.get(pageNum);
}

/** Page whose rendered box contains the pointer, if any. */
export function pageAtPoint(
  clientX: number,
  clientY: number,
): { pageNum: number; handle: RegisteredPage } | null {
  for (const [pageNum, handle] of handles) {
    const r = handle.el.getBoundingClientRect();
    if (
      clientX >= r.left &&
      clientX <= r.right &&
      clientY >= r.top &&
      clientY <= r.bottom
    ) {
      return { pageNum, handle };
    }
  }
  return null;
}
