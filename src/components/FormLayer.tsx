import { memo, useMemo } from 'react';
import type { CheckAnno, FieldLayout, FormField } from '../lib/types';
import { boxCss, type Geom } from '../lib/geom';
import { startAnnoMove } from '../lib/annoDrag';
import { labelHitsFor, type TextBox } from '../lib/labels';
import type { PrintedBox } from '../lib/printedBoxes';
import { useStore } from '../state/store';
import { uid } from '../lib/util';

interface Props {
  fields: FormField[];
  geom: Geom;
  texts?: TextBox[];
  printed?: PrintedBox[];
  page: number;
  /** When true, clicking a checkbox/radio caption toggles the control. */
  labelClicks?: boolean;
}

function layoutOf(
  field: FormField,
  layouts: Record<string, FieldLayout>,
): Required<FieldLayout> {
  const over = layouts[field.name] ?? {};
  return {
    fontSize: over.fontSize ?? field.fontSize,
    tracking: over.tracking ?? 0,
    dx: over.dx ?? 0,
    dy: over.dy ?? 0,
  };
}

function FormLayerBase({
  fields,
  geom,
  texts = [],
  printed = [],
  page,
  labelClicks = false,
}: Props) {
  const values = useStore((s) => s.formValues);
  const layouts = useStore((s) => s.fieldLayout);
  const setFieldValue = useStore((s) => s.setFieldValue);
  const setFocusedField = useStore((s) => s.setFocusedField);
  const addAnno = useStore((s) => s.addAnno);
  const removeAnno = useStore((s) => s.removeAnno);
  const annos = useStore((s) => s.annos);
  const selectedAnno = useStore((s) => s.selectedAnno);
  const labels = useMemo(() => labelHitsFor(fields, texts), [fields, texts]);
  const printedLabels = useMemo(() => {
    const fake: FormField[] = printed.map((b, i) => ({
      name: `printed::${i}`,
      type: 'checkbox',
      page,
      x: b.x,
      y: b.y,
      w: b.w,
      h: b.h,
      value: '',
      readOnly: false,
      multiline: false,
      fontSize: 10,
      widgetIndex: 0,
    }));
    return labelHitsFor(fake, texts);
  }, [printed, texts, page]);

  const toggle = (f: { name: string; type: string; exportValue?: string }) => {
    if (f.type === 'checkbox') {
      const on = !!values[f.name];
      setFieldValue(f.name, on ? '' : 'on');
      return;
    }
    if (f.exportValue) setFieldValue(f.name, f.exportValue);
  };

  const checkAt = (box: PrintedBox) => {
    const hit = annos.find(
      (a) =>
        a.kind === 'check' &&
        a.page === page &&
        Math.abs(a.x - box.x) < 1.5 &&
        Math.abs(a.y - box.y) < 1.5,
    );
    if (hit) removeAnno(hit.id);
    else
      addAnno({
        id: uid(),
        page,
        kind: 'check',
        createdAt: Date.now(),
        x: box.x,
        y: box.y,
        w: box.w,
        h: box.h,
      });
  };

  return (
    <>
      {fields.map((f, i) => {
        const css = boxCss(geom, f.x, f.y, f.w, f.h);
        const lay = layoutOf(f, layouts);
        const style: React.CSSProperties = {
          ...css,
          left: css.left + lay.dx * geom.scale,
          top: css.top - lay.dy * geom.scale,
          fontSize: Math.max(6, lay.fontSize * geom.scale),
          lineHeight: `${Math.max(8, css.height - 2)}px`,
          letterSpacing: lay.tracking * geom.scale,
        };
        const cls = `field${f.readOnly ? ' readonly' : ''}`;
        const key = `${f.name}::${f.widgetIndex}::${i}`;
        const val = values[f.name] ?? '';
        const focus = {
          onFocus: () => setFocusedField(f.name),
        };
        const hitPad = 5;
        const hit = {
          left: css.left - hitPad,
          top: css.top - hitPad,
          width: css.width + hitPad * 2,
          height: css.height + hitPad * 2,
        };

        if (f.type === 'checkbox') {
          return (
            <label key={key} className="check-hit" style={hit} title={f.name}>
              <input
                type="checkbox"
                className={cls}
                style={{
                  left: hitPad,
                  top: hitPad,
                  width: css.width,
                  height: css.height,
                }}
                checked={!!val}
                disabled={f.readOnly}
                onChange={(e) => setFieldValue(f.name, e.target.checked ? 'on' : '')}
              />
            </label>
          );
        }
        if (f.type === 'radio') {
          return (
            <label key={key} className="check-hit" style={hit} title={f.name}>
              <input
                type="radio"
                className={cls}
                style={{
                  left: hitPad,
                  top: hitPad,
                  width: css.width,
                  height: css.height,
                }}
                name={f.name}
                checked={!!f.exportValue && val === f.exportValue}
                disabled={f.readOnly}
                onChange={() => setFieldValue(f.name, f.exportValue ?? '')}
              />
            </label>
          );
        }
        if (f.type === 'dropdown' || f.type === 'optionlist') {
          return (
            <select
              key={key}
              className={cls}
              style={style}
              title={f.name}
              value={val}
              disabled={f.readOnly}
              onChange={(e) => setFieldValue(f.name, e.target.value)}
              {...focus}
            >
              <option value="" />
              {(f.options ?? []).map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          );
        }
        if (f.type === 'signature' || f.type === 'button') {
          return (
            <div
              key={key}
              className={`${cls} readonly`}
              style={{ ...style, pointerEvents: 'none' }}
              title={
                f.type === 'signature'
                  ? `${f.name} — use the Sign tool to place a signature`
                  : f.name
              }
            />
          );
        }
        if (f.comb && f.maxLength) {
          const cells = f.maxLength;
          const mid = (cells - 1) / 2;
          return (
            <div
              key={key}
              className={`${cls} comb`}
              style={{
                ...css,
                left: css.left + lay.dx * geom.scale,
                top: css.top - lay.dy * geom.scale,
              }}
              title={f.name}
            >
              {Array.from({ length: cells }, (_, n) => (
                <span
                  key={n}
                  className="comb-cell"
                  style={{
                    width: `${100 / cells}%`,
                    fontSize: Math.max(6, lay.fontSize * geom.scale),
                    transform: `translateX(${(n - mid) * lay.tracking * geom.scale}px)`,
                  }}
                >
                  {val[n] ?? ''}
                </span>
              ))}
              <input
                className="comb-input"
                value={val}
                maxLength={f.maxLength}
                readOnly={f.readOnly}
                onChange={(e) => setFieldValue(f.name, e.target.value)}
                {...focus}
              />
            </div>
          );
        }
        if (f.multiline) {
          return (
            <textarea
              key={key}
              className={cls}
              style={{ ...style, lineHeight: 1.25, paddingTop: 1 }}
              title={f.name}
              value={val}
              maxLength={f.maxLength}
              readOnly={f.readOnly}
              onChange={(e) => setFieldValue(f.name, e.target.value)}
              {...focus}
            />
          );
        }
        return (
          <input
            key={key}
            type="text"
            className={cls}
            style={style}
            title={f.name}
            value={val}
            maxLength={f.maxLength}
            readOnly={f.readOnly}
            onChange={(e) => setFieldValue(f.name, e.target.value)}
            {...focus}
          />
        );
      })}
      {labels.map((hit, i) => {
        const css = boxCss(geom, hit.x, hit.y, hit.w, hit.h);
        return (
          <button
            key={`lbl::${hit.name}::${hit.exportValue ?? ''}::${i}`}
            type="button"
            className="field-label-hit"
            tabIndex={-1}
            title={hit.type === 'checkbox' ? 'Toggle checkbox' : 'Select option'}
            style={{
              ...css,
              pointerEvents: labelClicks ? 'auto' : 'none',
            }}
            onClick={() => {
              if (!labelClicks) return;
              toggle(hit);
            }}
          />
        );
      })}
      {printed.map((box, i) => {
        const css = boxCss(geom, box.x, box.y, box.w, box.h);
        const mark = annos.find(
          (a) =>
            a.kind === 'check' &&
            a.page === page &&
            Math.abs(a.x - box.x) < 1.5 &&
            Math.abs(a.y - box.y) < 1.5,
        );
        const on = !!mark;
        return (
          <button
            key={`printed::${i}`}
            type="button"
            className={`printed-box${on ? ' on' : ''}`}
            title="Check this box"
            style={{
              ...css,
              left: css.left - 4,
              top: css.top - 4,
              width: css.width + 8,
              height: css.height + 8,
              fontSize: Math.max(10, css.height * 0.95),
              pointerEvents: labelClicks ? 'auto' : 'none',
            }}
            onClick={() => labelClicks && checkAt(box)}
          >
            {on ? (mark && mark.kind === 'check' && mark.mark === 'cross' ? '×' : '✓') : ''}
          </button>
        );
      })}
      {printedLabels.map((hit, i) => {
        const box = printed[Number(hit.name.split('::')[1])];
        if (!box) return null;
        const css = boxCss(geom, hit.x, hit.y, hit.w, hit.h);
        return (
          <button
            key={`plbl::${i}`}
            type="button"
            className="field-label-hit"
            tabIndex={-1}
            title="Check this box"
            style={{
              ...css,
              pointerEvents: labelClicks ? 'auto' : 'none',
            }}
            onClick={() => labelClicks && checkAt(box)}
          />
        );
      })}
      {annos
        .filter((a) => a.kind === 'check' && a.page === page)
        .map((a) => {
          if (a.kind !== 'check') return null;
          const covered = printed.some(
            (b) => Math.abs(a.x - b.x) < 1.5 && Math.abs(a.y - b.y) < 1.5,
          );
          if (covered) return null;
          const css = boxCss(geom, a.x, a.y, a.w, a.h);
          return (
            <div
              key={a.id}
              className={`printed-box on placed-mark${selectedAnno === a.id ? ' selected' : ''}`}
              style={{
                ...css,
                fontSize: Math.max(12, css.height * 0.95),
                pointerEvents: labelClicks ? 'auto' : 'none',
              }}
              onPointerDown={(e) => {
                if (!labelClicks) return;
                startAnnoMove(e, a as CheckAnno, page + 1);
              }}
            >
              {a.mark === 'cross' ? '×' : '✓'}
            </div>
          );
        })}
    </>
  );
}

export const FormLayer = memo(FormLayerBase);
