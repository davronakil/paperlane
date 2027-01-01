import type { Anno } from './types';
import { toPdf } from './geom';
import { translateAnno } from './clipboard';
import { getPageHandle, pageAtPoint } from './pageRegistry';
import { useStore } from '../state/store';

/** Drag a selected annotation, including onto another page of the same file. */
export function startAnnoMove(
  e: React.PointerEvent,
  anno: Anno,
  sourcePageNum: number,
) {
  const tool = useStore.getState().tool;
  if (tool !== 'select' || useStore.getState().pendingStamp) return;
  e.stopPropagation();
  e.preventDefault();
  useStore.getState().set('selectedAnno', anno.id);

  const source = getPageHandle(sourcePageNum);
  if (!source) return;
  const box = source.el.getBoundingClientRect();
  const grab = toPdf(source.geom, e.clientX - box.left, e.clientY - box.top);
  const snapshot = structuredClone(anno);
  const sx = e.clientX;
  const sy = e.clientY;
  let moved = false;
  let lastPage = sourcePageNum;

  const onMove = (ev: PointerEvent) => {
    if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 2) return;
    if (!moved) {
      moved = true;
      useStore.getState().commit();
    }
    const hit = pageAtPoint(ev.clientX, ev.clientY);
    const pageNum = hit?.pageNum ?? lastPage;
    const handle = hit?.handle ?? getPageHandle(pageNum);
    if (!handle) return;
    lastPage = pageNum;
    const r = handle.el.getBoundingClientRect();
    const now = toPdf(handle.geom, ev.clientX - r.left, ev.clientY - r.top);
    const next = translateAnno(snapshot, now[0] - grab[0], now[1] - grab[1]);
    useStore.getState().updateAnno(
      anno.id,
      { ...next, page: pageNum - 1 } as Partial<Anno>,
      false,
    );
  };

  const onUp = () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
  };

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
}
