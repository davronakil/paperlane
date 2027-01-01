/** Unit checks for signature knockout, checkbox label hits, form write-back
 *  and PNG alpha embedding. Run with:
 *    node --experimental-strip-types --test scripts/paperlane.test.mjs
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PDFDocument, PDFName } from 'pdf-lib';
import {
  estimatePaperColor,
  imageHasUsefulAlpha,
  knockOutBackground,
} from '../src/lib/signature-pixels.ts';
import { labelHitsFor } from '../src/lib/labels.ts';
import { applyFormValues, readFormFields } from '../src/lib/forms.ts';
import { readPdfJsFields, applyPdfJsFormValues } from '../src/lib/pdfFields.ts';
import {
  boxesNotCoveredByFields,
  findPrintedSquaresFromImage,
} from '../src/lib/printedBoxes.ts';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import {
  PASTE_NUDGE,
  annoBounds,
  clampAnnoToPage,
  duplicateAnno,
  translateAnno,
} from '../src/lib/clipboard.ts';

function rgba(w, h, fill) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    data[i * 4] = fill[0];
    data[i * 4 + 1] = fill[1];
    data[i * 4 + 2] = fill[2];
    data[i * 4 + 3] = fill[3] ?? 255;
  }
  return data;
}

function setPx(data, w, x, y, rgbaPx) {
  const i = (y * w + x) * 4;
  data[i] = rgbaPx[0];
  data[i + 1] = rgbaPx[1];
  data[i + 2] = rgbaPx[2];
  data[i + 3] = rgbaPx[3] ?? 255;
}

function alphaAt(data, w, x, y) {
  return data[(y * w + x) * 4 + 3];
}

describe('signature background knockout', () => {
  it('makes white paper transparent and keeps dark ink', () => {
    const w = 24;
    const h = 16;
    const data = rgba(w, h, [255, 255, 255, 255]);
    for (let x = 6; x < 18; x++) setPx(data, w, x, 8, [20, 20, 24, 255]);
    knockOutBackground(data, w, h, { threshold: 72 });
    assert.equal(alphaAt(data, w, 0, 0), 0);
    assert.equal(alphaAt(data, w, 23, 15), 0);
    assert.ok(alphaAt(data, w, 10, 8) > 200);
  });

  it('keeps blue ink on cream paper', () => {
    const w = 20;
    const h = 12;
    const data = rgba(w, h, [244, 236, 220, 255]);
    setPx(data, w, 10, 6, [30, 60, 170, 255]);
    const paper = estimatePaperColor(data, w, h);
    assert.ok(paper.r > 220 && paper.b > 200);
    knockOutBackground(data, w, h, { threshold: 72 });
    assert.equal(alphaAt(data, w, 1, 1), 0);
    assert.ok(alphaAt(data, w, 10, 6) > 200);
  });

  it('detects an image that already has transparency', () => {
    const data = rgba(4, 4, [0, 0, 0, 0]);
    setPx(data, 4, 1, 1, [10, 10, 10, 255]);
    assert.equal(imageHasUsefulAlpha(data), true);
    const opaque = rgba(4, 4, [255, 255, 255, 255]);
    assert.equal(imageHasUsefulAlpha(opaque), false);
  });
});

describe('checkbox label hits', () => {
  it('pairs a checkbox with the caption to its right', () => {
    const fields = [
      {
        name: 'applicant.newsletter',
        type: 'checkbox',
        page: 0,
        x: 56,
        y: 370,
        w: 15,
        h: 15,
        value: '',
        readOnly: false,
        multiline: false,
        fontSize: 11,
        widgetIndex: 0,
      },
    ];
    const texts = [
      { str: 'Send me the monthly newsletter', x: 78, y: 373, w: 160, h: 11 },
    ];
    const hits = labelHitsFor(fields, texts);
    assert.equal(hits.length, 1);
    assert.equal(hits[0].name, 'applicant.newsletter');
    assert.ok(hits[0].x >= 78);
    assert.ok(hits[0].w > 100);
  });

  it('stops a radio caption at the next control on the row', () => {
    const radio = (name, x, value) => ({
      name,
      type: 'radio',
      page: 0,
      x,
      y: 474,
      w: 16,
      h: 16,
      value: '',
      exportValue: value,
      readOnly: false,
      multiline: false,
      fontSize: 11,
      widgetIndex: 0,
    });
    const fields = [
      radio('applicant.tier', 56, 'Standard'),
      radio('applicant.tier', 176, 'Premium'),
      radio('applicant.tier', 296, 'Lifetime'),
    ];
    const texts = [
      { str: 'Standard', x: 78, y: 478, w: 52, h: 11 },
      { str: 'Premium', x: 198, y: 478, w: 52, h: 11 },
      { str: 'Lifetime', x: 318, y: 478, w: 52, h: 11 },
    ];
    const hits = labelHitsFor(fields, texts);
    assert.equal(hits.length, 3);
    assert.ok(hits[0].x + hits[0].w < 176);
    assert.ok(hits[1].x >= 198 && hits[1].x + hits[1].w < 296);
    assert.ok(hits[2].x >= 318);
  });
});

describe('form write-back', () => {
  it('checks and unchecks the sample membership boxes', async () => {
    const bytes = fs.readFileSync('public/samples/membership-form.pdf');
    const doc = await PDFDocument.load(bytes);
    const fields = readFormFields(doc);
    const boxes = fields.filter((f) => f.type === 'checkbox');
    assert.equal(boxes.length, 2);
    applyFormValues(doc, {
      'applicant.newsletter': 'on',
      'applicant.terms': 'on',
    });
    const saved = await doc.save();
    const again = await PDFDocument.load(saved);
    const form = again.getForm();
    assert.equal(form.getCheckBox('applicant.newsletter').isChecked(), true);
    assert.equal(form.getCheckBox('applicant.terms').isChecked(), true);

    applyFormValues(again, {
      'applicant.newsletter': '',
      'applicant.terms': 'on',
    });
    const saved2 = await again.save();
    const third = await PDFDocument.load(saved2);
    assert.equal(third.getForm().getCheckBox('applicant.newsletter').isChecked(), false);
    assert.equal(third.getForm().getCheckBox('applicant.terms').isChecked(), true);
  });
});

describe('printed squares and comb fields', () => {
  it('finds a hollow square drawn on the page', () => {
    const width = 80;
    const height = 80;
    const data = new Uint8ClampedArray(width * height * 4);
    data.fill(255);
    const paint = (x, y) => {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 20;
    };
    for (let i = 0; i <= 12; i++) {
      paint(20 + i, 24);
      paint(20 + i, 36);
      paint(20, 24 + i);
      paint(32, 24 + i);
    }
    const geom = {
      scale: 1,
      cw: width,
      ch: height,
      pdfW: width,
      pdfH: height,
      x0: 0,
      y0: 0,
      rotation: 0,
      vp: { convertToPdfPoint: (x, y) => [x, height - y] },
    };
    const boxes = findPrintedSquaresFromImage(data, width, height, 1, geom);
    assert.equal(boxes.length, 1);
    assert.ok(Math.abs(boxes[0].x - 20) < 2);
    assert.ok(Math.abs(boxes[0].w - 12) < 2);
  });

  it('drops printed squares that already have a widget on them', () => {
    const boxes = [{ x: 10, y: 10, w: 12, h: 12 }];
    const fields = [{ x: 9, y: 9, w: 14, h: 14 }];
    assert.equal(boxesNotCoveredByFields(boxes, fields).length, 0);
    assert.equal(boxesNotCoveredByFields(boxes, []).length, 1);
  });

  it('reads a comb field and writes it back through pdf.js', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([300, 200]);
    const form = doc.getForm();
    const field = form.createTextField('applicant.anumber');
    field.setMaxLength(9);
    field.enableCombing();
    field.addToPage(page, { x: 40, y: 80, width: 180, height: 18 });
    const bytes = await doc.save();
    const loaded = await PDFDocument.load(bytes);
    const libFields = readFormFields(loaded);
    assert.equal(libFields.length, 1);
    assert.equal(libFields[0].comb, true);
    assert.equal(libFields[0].maxLength, 9);

    const pdf = await getDocument({ data: bytes, verbosity: 0 }).promise;
    const jsFields = await readPdfJsFields(pdf);
    assert.equal(jsFields.length, 1);
    assert.equal(jsFields[0].comb, true);
    applyPdfJsFormValues(pdf, jsFields, { 'applicant.anumber': '123456789' });
    const saved = await pdf.saveDocument();
    const again = await getDocument({ data: saved, verbosity: 0 }).promise;
    const after = await readPdfJsFields(again);
    assert.equal(after[0].value, '123456789');
  });

  it('saves one pdf.js checkbox without checking the others', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([300, 200]);
    const form = doc.getForm();
    form.createCheckBox('choice.a').addToPage(page, { x: 40, y: 120, width: 14, height: 14 });
    form.createCheckBox('choice.b').addToPage(page, { x: 40, y: 90, width: 14, height: 14 });
    const bytes = await doc.save();
    const pdf = await getDocument({ data: bytes, verbosity: 0 }).promise;
    const fields = await readPdfJsFields(pdf);
    applyPdfJsFormValues(pdf, fields, { 'choice.a': 'on', 'choice.b': '' });
    const saved = await pdf.saveDocument();
    const again = await getDocument({ data: saved, verbosity: 0 }).promise;
    const after = await readPdfJsFields(again);
    assert.equal(after.find((f) => f.name === 'choice.a')?.value, 'on');
    assert.equal(after.find((f) => f.name === 'choice.b')?.value, '');
  });
});

describe('Homebrew formula', () => {
  it('builds from a pinned tarball, fetches npm first, and installs the paperlane launcher', () => {
    const formula = fs.readFileSync(new URL('../Formula/paperlane.rb', import.meta.url), 'utf8');
    const launcher = fs.readFileSync(new URL('../mac/paperlane-brew.sh', import.meta.url), 'utf8');
    assert.match(formula, /license "MIT"/);
    assert.match(formula, /url "https:\/\/github.com\/davronakil\/paperlane\/archive\/[0-9a-f]{40}\.tar\.gz"/);
    assert.match(formula, /sha256 "[0-9a-f]{64}"/);
    assert.doesNotMatch(formula, /^\s*head /m);
    assert.match(formula, /def fetch/);
    assert.match(formula, /npm", "ci"/);
    assert.match(formula, /mac\/paperlane-brew\.sh/);
    assert.match(formula, /@PAPERLANE_APP@/);
    assert.match(launcher, /--install/);
    assert.match(launcher, /--uninstall/);
    assert.match(launcher, /@PAPERLANE_APP@/);
    assert.doesNotMatch(launcher, /--HEAD/);
    assert.doesNotMatch(formula, /def post_install/);
  });
});

describe('annotation copy and paste', () => {
  const check = {
    id: 'chk1',
    page: 0,
    kind: 'check',
    createdAt: 1,
    x: 40,
    y: 80,
    w: 16,
    h: 16,
    mark: 'cross',
  };

  it('duplicates a mark with a new id, a nudge, and the same appearance', () => {
    const copy = duplicateAnno(check, { page: 0, nudge: 1, pageW: 300, pageH: 200 });
    assert.notEqual(copy.id, check.id);
    assert.equal(copy.kind, 'check');
    assert.equal(copy.mark, 'cross');
    assert.equal(copy.page, 0);
    assert.equal(copy.x, check.x + PASTE_NUDGE);
    assert.equal(copy.y, check.y - PASTE_NUDGE);
    assert.equal(check.x, 40);
  });

  it('pastes onto the page the user is viewing', () => {
    const copy = duplicateAnno(check, { page: 2, nudge: 1, pageW: 300, pageH: 200 });
    assert.equal(copy.page, 2);
    assert.equal(copy.w, 16);
  });

  it('moves every annotation kind, including highlights and signatures', () => {
    const highlight = {
      id: 'h1',
      page: 0,
      kind: 'highlight',
      createdAt: 1,
      rects: [{ x: 10, y: 20, w: 40, h: 8 }],
      color: '#ffd400',
      opacity: 0.4,
    };
    const moved = translateAnno(highlight, 5, -3);
    assert.equal(moved.rects[0].x, 15);
    assert.equal(moved.rects[0].y, 17);

    const image = {
      id: 'sig',
      page: 0,
      kind: 'image',
      createdAt: 1,
      x: 12,
      y: 18,
      w: 80,
      h: 30,
      src: 'data:image/png;base64,aaa',
      label: 'Signature',
    };
    const pasted = duplicateAnno(image, { page: 1, nudge: 2 });
    assert.equal(pasted.page, 1);
    assert.equal(pasted.src, image.src);
    assert.equal(pasted.x, image.x + PASTE_NUDGE * 2);
    assert.equal(pasted.label, 'Signature');
  });

  it('keeps a pasted mark on the page when the nudge would push it off', () => {
    const edge = { ...check, x: 290, y: 4 };
    const clamped = clampAnnoToPage(
      translateAnno(edge, PASTE_NUDGE, -PASTE_NUDGE),
      300,
      200,
    );
    const box = annoBounds(clamped);
    assert.ok(box.x >= 0);
    assert.ok(box.y >= 0);
    assert.ok(box.x + box.w <= 300);
    assert.ok(box.y + box.h <= 200);
  });

  it('keeps a pasted copy independent of the original mark', () => {
    const copy = duplicateAnno(check, { page: 1, nudge: 1 });
    copy.x = 99;
    assert.equal(check.x, 40);
    assert.equal(copy.page, 1);
    assert.notEqual(copy.id, check.id);
  });
});

describe('PNG alpha embedding', () => {
  it('writes an SMask so a transparent signature does not paint a box', async () => {
    // 2×1 PNG: left pixel transparent, right pixel opaque black.
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAADElEQVR4nGNggID/AAEIAQBNGY85AAAAAElFTkSuQmCC',
      'base64',
    );
    const doc = await PDFDocument.create();
    const page = doc.addPage([200, 200]);
    const img = await doc.embedPng(png);
    page.drawImage(img, { x: 20, y: 20, width: 80, height: 40 });
    const saved = await doc.save();
    const loaded = await PDFDocument.load(saved);
    const xobjs = loaded.getPages()[0].node.Resources()?.lookup(PDFName.of('XObject'));
    assert.ok(xobjs, 'page should have XObjects');
    const names = xobjs.keys();
    assert.ok(names.length >= 1);
    const image = xobjs.lookup(names[0]);
    const smask = image.dict.get(PDFName.of('SMask'));
    assert.ok(smask, 'transparent PNG must embed with an SMask');
  });
});
