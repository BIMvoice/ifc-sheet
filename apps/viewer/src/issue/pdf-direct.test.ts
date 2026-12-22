/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A sheet's line work written straight into the PDF page (`pdf-direct.ts`) paints what svg2pdf painted for it: the same
 * paths, in the same order, with the same colours, widths, dashes, joins, opacity, clips and layers. The measure is the
 * page drawn wholly by svg2pdf, as the issued PDF was before; both pages are read back operator by operator
 * (`test/pdf-content.ts`). What is not plain line work stays with svg2pdf, and a pen no longer costs a string a point.
 */
import '@/test/setup-dom.js';
import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as jspdf from 'jspdf';
import { painted, paintedDifference, type Painted } from '@/test/pdf-content.js';
import { drawSheet } from './pdf-build.js';
import { lineWork } from './pdf-direct.js';
import { optionalContent } from './pdf-ocg.js';

const W = 420;
const H = 297;
const PT = 72 / 25.4;
const LABELS = { groups: { sheet: 'Sheet', drawing: 'Model drawing', schedules: 'Schedules', drafting: 'Drafting layers' }, roles: { CUT: 'Cut lines' }, drafting: 'Drafting' };

/** A cut pen as the sheet writes one: `segments` separate lines in one path, numbers to two decimals. */
function cutPen(segments: number): string {
  let d = '';
  for (let i = 0; i < segments; i++) {
    const x = 30 + (i % 180) + 1 / 3;
    const y = 40 + ((i * 7) % 120) + 0.1 + 0.2;
    d += `M${x.toFixed(2)} ${y.toFixed(2)}L${(x + 4.5).toFixed(2)} ${(y + 1.25).toFixed(2)}`;
  }
  return d;
}

/**
 * A sheet with every kind of line work the paper draws, and beside it what must stay with svg2pdf: a fill with a hole
 * and a second face, a surface filled and stroked in its colour, an even-odd pane, hatch lines, a dashed pen, a long
 * cut pen, a faded underlay polyline, a symbol group of a line, an arc and a text, drafted lines and a polygon, all
 * clipped to the viewport; then the view's title.
 */
const sheetSvg = (segments: number, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}">`
  + `<rect x="0" y="0" width="${W}" height="${H}" fill="#fff"/>`
  + '<rect data-dxf-layer="FRAME" x="10" y="10" width="400" height="277" fill="none" stroke="#000" stroke-width="0.5"/>'
  + '<g data-viewport-id="v1"><clipPath id="vp-v1"><rect x="20" y="20" width="230" height="170"/></clipPath><g clip-path="url(#vp-v1)">'
  + '<path id="fill" data-dxf-layer="FILL" d="M30.00 30.00L130.00 30.00L130.00 36.00L30.00 36.00ZM40.25 31.00L40.25 35.00L50.75 35.00ZM10.00 25.00L60.00 25.00L60.00 32.00Z" fill="#c8c8c8" fill-rule="nonzero" stroke="none" stroke-width="0" stroke-linejoin="round"/>'
  + '<path id="surface" data-dxf-layer="SURFACE" d="M140.00 30.00L170.00 30.00L170.00 50.00Z" fill="#aa3311" fill-rule="nonzero" stroke="#aa3311" stroke-width="0.1" stroke-linejoin="round"/>'
  + '<g data-dxf-layer="SYMBOLS"><path id="pane" d="M180 30L200 30L200 50L180 50ZM185 35L195 35L195 45L185 45Z" fill="#88aacc" fill-rule="evenodd" stroke="none"/></g>'
  + '<path id="hatch" data-dxf-layer="HATCH" d="M30.00 31.00L35.00 36.00M32.50 30.00L38.50 36.00" fill="none" stroke="#000000" stroke-width="0.13" stroke-linejoin="round"/>'
  + '<path id="hidden" data-dxf-layer="HIDDEN" d="M30.00 38.00L130.00 38.00M30.00 39.50L131.25 39.50" fill="none" stroke="#808080" stroke-width="0.18" stroke-dasharray="1.5 0.75" stroke-linejoin="round"/>'
  + `<path id="cut" data-dxf-layer="CUT" d="${cutPen(segments)}" fill="none" stroke="#000000" stroke-width="0.5" stroke-linejoin="round"/>`
  + '<g opacity="0.5"><polyline id="underlay" data-dxf-layer="XREF" fill="none" stroke="#ff0000" stroke-width="0.18" points="30,60 80.5,60 80.5,90"/></g>'
  + '<g id="door" data-dxf-layer="SYMBOLS"><path id="leaf" d="M60 60L70 60" stroke="#000" stroke-width="0.25" fill="none"/>'
  + '<path id="swing" d="M60 60A10 10 0 0 1 70 70" stroke="#000" stroke-width="0.13" fill="none"/>'
  + '<text x="65" y="65" font-size="2.5" font-family="helvetica" fill="#000" stroke="none">D1</text>'
  + '<path id="sill" d="M60,72 70,72 70,74" stroke="#000" stroke-width="0.25" fill="none"/></g>'
  + '<g data-dxf-layer="Walls"><line id="drafted" x1="100" y1="100" x2="110" y2="100" stroke="#000" stroke-width="0.35" stroke-linecap="round"/></g>'
  + '<path id="step" data-dxf-layer="Walls" d="M100 110H120V120" stroke="#0000ff" stroke-width="0.35" fill="none"/>'
  + '<polygon id="polygon" data-dxf-layer="Walls" points="150,100 160,100 155,110" fill="rgb(0, 255, 0)" stroke="#000" stroke-width="0.2" stroke-opacity="0.4"/>'
  + '<path id="black" data-dxf-layer="Walls" d="M200 100L210 100L205 110Z"/>'
  + `${extra}</g>`
  + '<text data-dxf-layer="VIEWPORT-LABELS" x="20" y="200" font-size="3.5" font-family="helvetica" fill="#000">Ground floor plan 1:100</text></g>'
  + '</svg>';

const parse = (svg: string) => new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement as unknown as SVGSVGElement;

interface Drawn { content: string; strings: number; items: Painted[]; layerKey: (name: string) => string }

/** The sheet on a page of a new document; `direct` false draws every run through svg2pdf. */
async function drawn(svg: string, direct: boolean): Promise<Drawn> {
  const doc = new jspdf.jsPDF({ unit: 'mm', format: [W, H], orientation: 'landscape', compress: false });
  const oc = optionalContent(doc);
  const root = parse(svg);
  await drawSheet(doc, oc, root, W, H, LABELS, direct ? lineWork(root) : null);
  const page = (doc.internal as unknown as { pages: string[][] }).pages[1];
  const content = page.join('\n');
  return { content, strings: page.length, items: painted(content), layerKey: (name) => `/OC${oc.layers().findIndex((l) => l.name === name) + 1}` };
}

before(async () => {
  // svg2pdf finds jsPDF on the window when it is loaded outside a bundler.
  (globalThis.window as unknown as { jspdf?: typeof jspdf }).jspdf = jspdf;
  await import('svg2pdf.js');
});

describe('a sheet\'s line work written straight into the PDF page', () => {
  it('paints the same paths, in the same order, with the same state, clips and layers as svg2pdf did', async () => {
    const svg = sheetSvg(400);
    const [was, now] = [await drawn(svg, false), await drawn(svg, true)];
    assert.equal(paintedDifference(was.items, now.items), null);
    // The measure is not empty: every kind of paint is on the page, and the texts.
    for (const op of ['S', 'f', 'f*', 'B', 'text']) assert.ok(was.items.some((p) => p.op === op), `the page paints ${op}`);
    assert.ok(now.items.filter((p) => p.op === 'text').length >= 2, 'the symbol\'s mark and the view title are still written');
  });

  it('keeps each pen in its layer, under the viewport\'s clip, with its own pen', async () => {
    const after = await drawn(sheetSvg(400), true);
    const cut = after.items.filter((p) => p.op === 'S' && p.stroke && Math.abs(p.stroke.width - 0.5 * PT) < 1e-6 && p.layers[0] === after.layerKey('Cut lines'));
    assert.equal(cut.length, 1, 'the cut pen is one stroked path, in the Cut lines layer');
    assert.equal(cut[0].path.filter((v) => v === 'm').length, 400, 'with every one of its lines');
    // The page, then the viewport's box: 20 mm from the left, 230 mm wide.
    assert.equal(cut[0].clips.length, 2);
    const xs = cut[0].clips[1].filter((v): v is number => typeof v === 'number').filter((_, i) => i % 2 === 0);
    assert.ok(Math.abs(Math.min(...xs) - 20 * PT) < 1e-6 && Math.abs(Math.max(...xs) - 250 * PT) < 1e-6, `the clip spans ${xs.join(', ')}`);
    assert.equal(cut[0].stroke?.join, 1, 'round joins');
    const hidden = after.items.filter((p) => p.op === 'S' && p.stroke && Math.abs(p.stroke.width - 0.18 * PT) < 1e-6 && p.stroke.dash.length === 3);
    assert.equal(hidden.length, 1);
    const dash = hidden[0].stroke?.dash ?? [];
    assert.ok(Math.abs(dash[0] - 1.5 * PT) < 1e-6 && Math.abs(dash[1] - 0.75 * PT) < 1e-6, `dashes of ${dash.join(', ')}`);
    const underlay = after.items.find((p) => p.layers[0] === after.layerKey('Drafting: XREF'));
    assert.ok(underlay && underlay.gs !== '', 'the faded underlay is drawn with an opacity state');
    assert.ok(after.content.includes(`/OC ${after.layerKey('Cut lines')} BDC`));
  });

  it('takes the plain lines and fills, and leaves text, curves, shapes and anything it does not read to svg2pdf', () => {
    const root = parse(sheetSvg(3,
      '<path id="moved" d="M1 2L3 4" transform="translate(5 5)" stroke="#000"/>'
      + '<g transform="scale(2)"><path id="scaled" d="M1 2L3 4" stroke="#000"/></g>'
      + '<path id="patterned" d="M1 2L3 4L5 6Z" fill="url(#p)"/>'
      + '<path id="named" d="M1 2L3 4" stroke="rebeccapurple"/>'
      + '<path id="relative" d="M1 2l3 4" stroke="#000"/>'
      + '<path id="short" d="M1 2L3" stroke="#000"/>'
      + '<path id="zero-led" d="M05 1L2 3" stroke="#000"/>'
      + '<path id="styled" d="M1 2L3 4" style="stroke:#f00"/>'
      + '<path id="arrowed" d="M1 2L3 4" stroke="#000" marker-end="url(#m)"/>'
      + '<g visibility="hidden"><path id="hidden-away" d="M1 2L3 4" stroke="#000"/></g>'));
    const lines = lineWork(root);
    const holds = (id: string) => { const el = root.querySelector(`[id="${id}"]`); assert.ok(el, id); return lines.holds(el); };
    for (const id of ['fill', 'surface', 'pane', 'hatch', 'hidden', 'cut', 'underlay', 'leaf', 'sill', 'drafted', 'step', 'polygon', 'black']) assert.equal(holds(id), true, `${id} goes straight to the page`);
    for (const id of ['swing', 'door', 'moved', 'scaled', 'patterned', 'named', 'relative', 'short', 'zero-led', 'styled', 'arrowed', 'hidden-away']) assert.equal(holds(id), false, `${id} stays with svg2pdf`);
    for (const el of Array.from(root.querySelectorAll('rect, text, clipPath'))) assert.equal(lines.holds(el), false);
  });

  it('leaves a whole sheet to svg2pdf when it carries a style sheet', () => {
    const root = parse(sheetSvg(3, '<style>path { stroke: red }</style>'));
    const cut = root.querySelector('[id="cut"]');
    assert.ok(cut);
    assert.equal(lineWork(root).holds(cut), false);
  });

  it('draws the page the same when the sheet has what it leaves to svg2pdf between its lines', async () => {
    const svg = sheetSvg(50, '<path d="M210 120L220 120" transform="translate(1 1)" stroke="#000" stroke-width="0.25"/><path d="M210 130L220 130L215 140Z" fill="#123456"/>');
    const [was, now] = [await drawn(svg, false), await drawn(svg, true)];
    assert.equal(paintedDifference(was.items, now.items), null);
  });

  it('hands jsPDF a pen as a few strings, where svg2pdf handed it a string a point', async () => {
    const svg = sheetSvg(6000);
    const [was, now] = [await drawn(svg, false), await drawn(svg, true)];
    assert.ok(was.strings > 12000, `svg2pdf: ${was.strings} strings`);
    assert.ok(now.strings < 1000, `direct: ${now.strings} strings`);
    assert.equal(paintedDifference(was.items, now.items), null);
  });
});
