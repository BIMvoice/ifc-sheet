/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #831: the sheet's DXF in model units. A viewport (`data-dxf-frame`: where its drawing's origin is on the paper, paper millimetres per metre)
 * is written at its model coordinates in metres, as it reads on the sheet and never mirrored, and what stands outside a viewport (the frame,
 * the title block) is left out.
 * The element layer standard names a wall's layer from its class and IsExternal.
 */

import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { dxfCadRules, type DxfUnits } from '@bimvoice/ifcsheet/dxf';
import { cleanup } from '@/test/render.js';
import { useProjectStore } from '@/project/project-store';
import type { ProjectSheet, ProjectView } from '@/project/types';
import { useDxfExportOptions } from './dxf-export-options';
import { sheetDxfViews, svgToDxf } from './sheet-dxf';

const NS = 'http://www.w3.org/2000/svg';
const text = (svg: SVGSVGElement, units: DxfUnits, cad: Parameters<typeof svgToDxf>[4] = []) => new TextDecoder('latin1').decode(svgToDxf(svg, 297, 'm', 1, cad, units));

/** A 1:50 viewport whose origin is at paper (100, 100): a 200 mm line, a 10 m wall; and a frame line outside it. `to` moves the line's end. */
function sheet(wall: Record<string, string>, to = { x2: '300', y2: '100' }): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 420 297');
  const outside = document.createElementNS(NS, 'line');
  for (const [k, v] of Object.entries({ x1: '0', y1: '0', x2: '420', y2: '0', style: 'stroke:#000000', 'data-dxf-layer': 'FRAME' })) outside.setAttribute(k, v);
  const g = document.createElementNS(NS, 'g');
  g.setAttribute('data-dxf-frame', '100 100 20');
  const line = document.createElementNS(NS, 'line');
  for (const [k, v] of Object.entries({ x1: '100', y1: '100', ...to, style: 'stroke:#000000', 'data-dxf-layer': 'CUT', ...wall })) line.setAttribute(k, v);
  g.appendChild(line);
  svg.append(outside, g);
  document.body.appendChild(svg);
  return svg;
}

/** The x values of group code 10 and 11 in a DXF text. */
const entities = (dxf: string) => { const a = dxf.indexOf('\nENTITIES\n'); return dxf.slice(a, dxf.indexOf('ENDSEC', a)); };
const xs = (dxf: string) => { const l = entities(dxf).split(/\r?\n/); return l.flatMap((v, i) => (['10', '11'].includes(v.trim()) && i % 2 === 0 ? [Number(l[i + 1])] : [])); };
const ys = (dxf: string) => { const l = entities(dxf).split(/\r?\n/); return l.flatMap((v, i) => (['20', '21'].includes(v.trim()) && i % 2 === 0 ? [Number(l[i + 1])] : [])); };
const layers = (dxf: string) => { const l = dxf.split(/\r?\n/); return l.flatMap((v, i) => (v.trim() === '8' && i % 2 === 0 ? [l[i + 1]] : [])); };

describe('a sheet exported as DXF in model units (#831)', () => {
  // happy-dom has no layout, so `getScreenCTM` is missing and the DXF walker writes nothing: give every element the identity.
  const proto = SVGElement.prototype as unknown as { getScreenCTM?: () => DOMMatrix };
  const own = Object.getOwnPropertyDescriptor(proto, 'getScreenCTM');
  beforeEach(() => { proto.getScreenCTM = () => new DOMMatrix(); });
  afterEach(() => {
    cleanup();
    if (own) Object.defineProperty(proto, 'getScreenCTM', own);
    else delete proto.getScreenCTM;
  });

  it('writes a viewport at its true size in metres and leaves the frame out', () => {
    const file = text(sheet({}), 'model');
    const x = xs(file);
    assert.deepEqual([Math.min(...x), Math.max(...x)], [0, 10]);
    assert.ok(!layers(file).includes('FRAME'));
    assert.match(file, /\$INSUNITS\s+70\s+6\b/);
  });

  it('writes up the paper as north, as the sheet reads: a plan is not mirrored about X (#831)', () => {
    // 40 mm up the paper at 1:50 is 2 m north; the mirrored file wrote it 2 m south.
    const file = text(sheet({}, { x2: '100', y2: '60' }), 'model');
    assert.deepEqual(ys(file), [0, 2]);
    assert.deepEqual(xs(file), [0, 0]);
  });

  it('writes the same sheet in paper millimetres by default', () => {
    const file = text(sheet({}), 'paper');
    const x = xs(file);
    assert.deepEqual([Math.min(...x), Math.max(...x)], [0, 420]);
    assert.match(file, /\$INSUNITS\s+70\s+4\b/);
  });

  it('by element, an external wall goes on A-WALL-EXTR and an internal one on A-WALL-INTR', () => {
    const rules = dxfCadRules(undefined, 'element');
    assert.ok(layers(text(sheet({ 'data-dxf-class': 'IfcWallStandardCase', 'data-dxf-external': '1' }), 'model', rules)).includes('A-WALL-EXTR'));
    assert.ok(layers(text(sheet({ 'data-dxf-class': 'IfcWallStandardCase', 'data-dxf-external': '0' }), 'model', rules)).includes('A-WALL-INTR'));
  });
});

describe('a sheet exported as DXF in model millimetres (#1078)', () => {
  const proto = SVGElement.prototype as unknown as { getScreenCTM?: () => DOMMatrix };
  const own = Object.getOwnPropertyDescriptor(proto, 'getScreenCTM');
  beforeEach(() => { proto.getScreenCTM = () => new DOMMatrix(); });
  afterEach(() => {
    cleanup();
    if (own) Object.defineProperty(proto, 'getScreenCTM', own);
    else delete proto.getScreenCTM;
  });

  /** The heights (group 40) of the TEXT entities of a DXF text. */
  const textHeights = (dxf: string) => {
    const l = entities(dxf).split(/\r?\n/).map((v) => v.trim());
    const out: number[] = [];
    let inText = false;
    // Group codes stand at even lines, their values after them (as `xs` reads them).
    for (let i = 0; i + 1 < l.length; i += 2) {
      if (l[i] === '0') inText = l[i + 1] === 'TEXT';
      else if (inText && l[i] === '40') out.push(Number(l[i + 1]));
    }
    return out;
  };
  /** The same sheet with a 5 mm text in the viewport. */
  const withText = () => {
    const svg = sheet({});
    const t = document.createElementNS(NS, 'text');
    t.setAttribute('x', '110');
    t.setAttribute('y', '90');
    t.setAttribute('style', 'font-size:5px');
    t.textContent = 'Wall';
    svg.querySelector('[data-dxf-frame]')?.appendChild(t);
    return svg;
  };

  it('writes the 10 m wall 10000 long, and says millimetres ($INSUNITS 4)', () => {
    const file = text(sheet({}), 'model-mm');
    const x = xs(file);
    assert.deepEqual([Math.min(...x), Math.max(...x)], [0, 10_000]);
    assert.ok(!layers(file).includes('FRAME'));
    assert.match(file, /\$INSUNITS\s+70\s+4\b/);
  });

  it('scales a text\'s height with the drawing: 1000 times its height in the metre file', () => {
    const m = textHeights(text(withText(), 'model'));
    const mm = textHeights(text(withText(), 'model-mm'));
    assert.equal(m.length, 1);
    assert.equal(mm.length, 1);
    assert.ok(Math.abs(mm[0] - m[0] * 1000) < 1e-3 * Math.max(1, mm[0]), `${mm[0]} against ${m[0]} m`);
  });
});


describe('a sheet exported as DXF in model units with viewports at two scales', () => {
  const proto = SVGElement.prototype as unknown as { getScreenCTM?: () => DOMMatrix };
  const own = Object.getOwnPropertyDescriptor(proto, 'getScreenCTM');
  beforeEach(() => { proto.getScreenCTM = () => new DOMMatrix(); });
  afterEach(() => {
    cleanup();
    if (own) Object.defineProperty(proto, 'getScreenCTM', own);
    else delete proto.getScreenCTM;
  });

  /** A 1:50 viewport (20 mm per metre) and a 1:100 one (10 mm per metre), each with one line on CUT. */
  const twoViews = () => {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 420 297');
    for (const [x, s] of [[100, 20], [250, 10]] as const) {
      const g = document.createElementNS(NS, 'g');
      g.setAttribute('data-dxf-frame', `${x} 100 ${s}`);
      const line = document.createElementNS(NS, 'line');
      for (const [k, v] of Object.entries({ x1: String(x), y1: '100', x2: String(x + 40), y2: '100', style: 'stroke:#000000', 'data-dxf-layer': 'CUT' })) line.setAttribute(k, v);
      g.appendChild(line);
      svg.appendChild(g);
    }
    document.body.appendChild(svg);
    return svg;
  };
  /** The line-type scale (group code 48) of each entity on CUT, 1 where it has none. */
  const scales = (dxf: string) => {
    const l = entities(dxf).split(/\r?\n/).map((v) => v.trim());
    const out: number[] = [];
    let layer = '';
    let scale = 1;
    for (let i = 0; i + 1 < l.length; i += 2) {
      if (l[i] === '0') {
        if (layer === 'CUT') out.push(scale);
        layer = '';
        scale = 1;
      } else if (l[i] === '8') layer = l[i + 1];
      else if (l[i] === '48') scale = Number(l[i + 1]);
    }
    if (layer === 'CUT') out.push(scale);
    return out;
  };

  it('draws the 1:100 view\'s dashes at its own scale: its entities carry line-type scale 2, the 1:50 view\'s none', () => {
    for (const units of ['model', 'model-mm'] as const) assert.deepEqual(scales(text(twoViews(), units)), [1, 2], units);
  });

  it('writes no line-type scale in paper units', () => {
    assert.deepEqual(scales(text(twoViews(), 'paper')), [1, 1]);
  });

  // The DXF audit of 2026-12-18: each view at its own model coordinates put two storeys one on the other in one file. In model units a
  // sheet of several views is a working file per view, as the engine writes it (`sheetDxfFiles`).
  it('in model units writes a file per view, each with that view only, named by the view', () => {
    const svg = twoViews();
    const frames = [...svg.querySelectorAll('[data-dxf-frame]')];
    frames.forEach((g, i) => g.setAttribute('data-viewport-id', `vp${i}`));
    const sheet = { id: 's', number: 'A-101', name: 'Plans', viewports: [{ id: 'vp0', viewId: 'ground' }, { id: 'vp1', viewId: 'attic' }] } as unknown as ProjectSheet;
    const views = [{ id: 'ground', name: 'Ground floor', kind: 'plan' }, { id: 'attic', name: 'Attic', kind: 'plan' }] as unknown as ProjectView[];
    const before = { options: useDxfExportOptions.getState(), views: useProjectStore.getState().views };
    try {
      useProjectStore.setState({ views });
      useDxfExportOptions.setState({ layers: 'pen', units: 'paper' });
      assert.equal(sheetDxfViews(svg, sheet), null, 'on paper the sheet is one file');
      useDxfExportOptions.setState({ layers: 'pen', units: 'model' });
      const files = sheetDxfViews(svg, sheet)!;
      assert.deepEqual(files.map((f) => f.view), ['Ground floor', 'Attic']);
      // 40 paper mm at 20 mm per metre is 2 m; at 10 mm per metre, 4 m: each file holds its own view's one line, from its own origin.
      const spans = files.map((f) => { const d = new TextDecoder('latin1').decode(f.data); return { n: layers(d).filter((l) => l === 'CUT').length, x: xs(d) }; });
      assert.deepEqual(spans.map((v) => v.n), [1, 1]);
      assert.deepEqual(spans.map((v) => [Math.min(...v.x), Math.max(...v.x)]), [[0, 2], [0, 4]]);
      // Each file is its view's own: no line-type scale, as the first view of a file sets it.
      assert.deepEqual(files.map((f) => scales(new TextDecoder('latin1').decode(f.data))), [[1], [1]]);
      // A view placed twice is one file holding both; with no second view the sheet keeps its one file.
      const twice = { ...sheet, viewports: [{ id: 'vp0', viewId: 'ground' }, { id: 'vp1', viewId: 'ground' }] } as unknown as ProjectSheet;
      assert.equal(sheetDxfViews(svg, twice), null);
    } finally {
      useDxfExportOptions.setState(before.options);
      useProjectStore.setState({ views: before.views });
    }
  });
});
