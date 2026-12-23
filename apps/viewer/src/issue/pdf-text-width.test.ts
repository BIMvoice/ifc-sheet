/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The page measures the issued PDF's text in the PDF's own font, and a text with a `textLength` is placed by that length. */
import '@/test/setup-dom.js';
import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { jsPDF } from 'jspdf';
import { embedFonts } from './pdf-fonts.js';
import { alignByTextLength, lendEmbeddedFont } from './pdf-text-width.js';

const file = (url: string) => new Uint8Array(readFileSync(new URL(`../../public${url}`, import.meta.url)));
const SVG = 'http://www.w3.org/2000/svg';
const svg = (inner: string): Element => new DOMParser().parseFromString(`<svg xmlns="${SVG}">${inner}</svg>`, 'image/svg+xml').documentElement;

describe('a text with a textLength', () => {
  const placed = (attributes: string, inner = '22.70') => {
    const root = svg(`<text ${attributes}>${inner}</text>`);
    alignByTextLength(root);
    const text = root.querySelector('text')!;
    return [Number(text.getAttribute('x')), text.getAttribute('text-anchor')];
  };

  it('starts half its length before its middle, or its whole length before its end', () => {
    assert.deepEqual(placed('x="100" text-anchor="middle" textLength="6"'), [97, 'start']);
    assert.deepEqual(placed('x="100" text-anchor="end" textLength="6"'), [94, 'start']);
  });

  it('stays where it is when it is left-aligned, has no length, or is set in pieces', () => {
    assert.deepEqual(placed('x="100" text-anchor="start" textLength="6"'), [100, 'start']);
    assert.deepEqual(placed('x="100" text-anchor="middle"'), [100, 'middle']);
    assert.deepEqual(placed('x="100" text-anchor="middle" textLength="6"', '<tspan>22</tspan><tspan>.70</tspan>'), [100, 'middle']);
  });
});

describe('the font lent to the page', () => {
  const page = globalThis as unknown as { FontFace?: unknown };
  const [priorFace, priorFonts] = [page.FontFace, Object.getOwnPropertyDescriptor(document, 'fonts')];
  afterEach(() => {
    page.FontFace = priorFace;
    if (priorFonts) Object.defineProperty(document, 'fonts', priorFonts);
    else Reflect.deleteProperty(document, 'fonts');
  });

  /** A page that keeps the faces it is given; `load` says whether a face can be read. */
  function pageWith(load: () => Promise<void>) {
    const held = new Set<{ family: string; bytes: Uint8Array; weight: string }>();
    page.FontFace = class {
      weight: string;
      constructor(readonly family: string, readonly bytes: Uint8Array, d: { weight: string }) { this.weight = d.weight; }
      async load() { await load(); return this; }
    };
    Object.defineProperty(document, 'fonts', { configurable: true, value: held });
    return held;
  }

  it('is the regular and the bold the PDF embeds, byte for byte, and is taken back', async () => {
    const held = pageWith(async () => {});
    const doc = new jsPDF();
    assert.ok(await embedFonts(doc, async (url) => file(url)));
    const takeBack = await lendEmbeddedFont(doc);
    assert.deepEqual([...held].map((f) => [f.family, f.weight]), [['Inter', '400'], ['Inter', '700']]);
    for (const [i, name] of ['Regular', 'Bold'].entries()) assert.ok(Buffer.from([...held][i].bytes).equals(Buffer.from(file(`/fonts/Inter-${name}.ttf`))), name);
    takeBack();
    assert.equal(held.size, 0);
  });

  it('is not asked for when the font files could not be loaded: nothing throws, and the PDF keeps the standard font', async () => {
    const held = pageWith(async () => assert.fail('no face to load'));
    const doc = new jsPDF();
    assert.equal(await embedFonts(doc, async () => { throw new Error('404'); }), false);
    (await lendEmbeddedFont(doc))();
    assert.equal(held.size, 0);
  });

  it('is left out, with nothing thrown, by a browser that refuses it', async () => {
    const held = pageWith(async () => { throw new Error('refused'); });
    const doc = new jsPDF();
    await embedFonts(doc, async (url) => file(url));
    (await lendEmbeddedFont(doc))();
    assert.equal(held.size, 0);
  });
});
