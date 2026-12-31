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
