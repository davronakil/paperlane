import type { PDFDocumentProxy } from './pdfjs';
import type { FieldType, FormField } from './types';

/** Read widgets through pdf.js. Unlike pdf-lib, this can see fields in
 *  permission-encrypted files such as the USCIS forms, which open with an
 *  empty password but whose objects pdf-lib cannot decrypt. */
export async function readPdfJsFields(pdf: PDFDocumentProxy): Promise<FormField[]> {
  const out: FormField[] = [];
  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    let annots: any[] = [];
    try {
      annots = await page.getAnnotations({ intent: 'display' });
    } catch {
      continue;
    }
    const widgetIndex = new Map<string, number>();
    for (const a of annots) {
      if (a.subtype !== 'Widget' || a.hidden) continue;
      const rect = a.rect as number[] | undefined;
      if (!rect || rect.length < 4) continue;
      const x = Math.min(rect[0], rect[2]);
      const y = Math.min(rect[1], rect[3]);
      const w = Math.abs(rect[2] - rect[0]);
      const h = Math.abs(rect[3] - rect[1]);
      if (w <= 0 || h <= 0) continue;

      let type: FieldType = 'text';
      if (a.fieldType === 'Tx') type = 'text';
      else if (a.fieldType === 'Btn') {
        if (a.radioButton) type = 'radio';
        else if (a.checkBox) type = 'checkbox';
        else type = 'button';
      } else if (a.fieldType === 'Ch') type = a.combo ? 'dropdown' : 'optionlist';
      else if (a.fieldType === 'Sig') type = 'signature';
      else continue;

      const name = String(a.fieldName || a.id);
      const wi = widgetIndex.get(name) ?? 0;
      widgetIndex.set(name, wi + 1);

      let value = '';
      const raw = a.fieldValue;
      if (type === 'checkbox') {
        value = raw && raw !== 'Off' ? 'on' : '';
      } else if (type === 'radio') {
        value = raw && raw !== 'Off' ? String(raw) : '';
      } else if (type === 'dropdown' || type === 'optionlist') {
        value = Array.isArray(raw) ? String(raw[0] ?? '') : String(raw ?? '');
      } else if (type === 'text') {
        value = raw == null ? '' : String(raw);
      }

      const maxLength = a.maxLen > 0 ? a.maxLen : undefined;
      const comb = !!a.comb && type === 'text';
      const cap = h * 0.68;
      const fontSize = Math.max(5.5, Math.min(cap, comb ? h * 0.72 : 11));

      let options: string[] | undefined;
      if (Array.isArray(a.options)) {
        options = a.options.map((o: any) =>
          typeof o === 'string' ? o : String(o.displayValue ?? o.exportValue ?? ''),
        );
      }

      out.push({
        name,
        type,
        page: pageNum - 1,
        x,
        y,
        w,
        h,
        value,
        options,
        exportValue:
          type === 'checkbox' || type === 'radio'
            ? String(a.exportValue ?? a.buttonValue ?? a.fieldValue ?? 'Yes')
            : undefined,
        readOnly: !!a.readOnly,
        multiline: !!a.multiLine,
        maxLength,
        fontSize,
        widgetIndex: wi,
        widgetId: String(a.id),
        comb,
      });
    }
  }
  return out;
}

/** Push overlay values into pdf.js so saveDocument() writes them back. */
export function applyPdfJsFormValues(
  pdf: PDFDocumentProxy,
  fields: FormField[],
  values: Record<string, string>,
) {
  const storage = pdf.annotationStorage;
  const seen = new Set<string>();
  for (const f of fields) {
    if (!f.widgetId || seen.has(f.widgetId)) continue;
    seen.add(f.widgetId);
    const val = values[f.name] ?? '';
    try {
      if (f.type === 'checkbox') {
        // pdf.js stores checkbox state as a boolean. The string "Off" is
        // truthy there and checks every box on save.
        storage.setValue(f.widgetId, { value: !!val });
      } else if (f.type === 'radio') {
        const on = !!val && val === (f.exportValue || val);
        storage.setValue(f.widgetId, { value: on });
      } else if (f.type === 'text' || f.type === 'dropdown' || f.type === 'optionlist') {
        storage.setValue(f.widgetId, { value: val });
      }
    } catch {
      /* a widget pdf.js will not rewrite */
    }
  }
}
