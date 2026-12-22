/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import '@/test/setup-dom.js';
import { installLayout } from '@/test/dom-layout.js';
installLayout();
import { act } from 'react';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { unzipSync } from 'fflate';
import { DEFAULT_DXF_EXPORT } from '@bimvoice/ifcsheet/dxf';
import { cleanup, click, render } from '@/test/render.js';
import { cancelCommand } from '@/drafting/session';
import { clearDraftHistory } from '@/drafting/draft-store';
import { resetProject, useProjectStore } from '@/project/project-store';
import { startDrawingSet } from '@/project/drawing-set-actions';
import { defaultViews } from '@/project/view-defaults';
import type { ModelExtent } from '@/project/drawing-set';
import { useDxfExportOptions } from '../sheets/dxf-export-options';
import { SteppedSheet } from './SteppedSheet.js';

/**
 * #1055: the standalone sheet's DXF button offers the sheet panel's options (layers by pen or element, units of the paper or the model)
 * and exports with them, instead of writing the print file at once.
 */

const HOUSE: ModelExtent = { min: { x: 0, y: 0, z: 0 }, max: { x: 10, y: 6, z: 7 } };
const NS = 'http://www.w3.org/2000/svg';

const saved: Blob[] = [];
const urlProto = URL as unknown as { createObjectURL: (b: Blob) => string; revokeObjectURL: (u: string) => void };
const own = { create: urlProto.createObjectURL, revoke: urlProto.revokeObjectURL };
const proto = SVGElement.prototype as unknown as { getScreenCTM?: () => DOMMatrix };
const ownCtm = Object.getOwnPropertyDescriptor(proto, 'getScreenCTM');

beforeEach(() => {
  cancelCommand();
  resetProject();
  clearDraftHistory();
  const levels = [{ name: 'Ground Floor', elevation: 0, storeyGlobalIds: ['L0'] }];
  useProjectStore.setState({ levels, views: defaultViews(levels) });
  startDrawingSet(null, HOUSE);
  useDxfExportOptions.setState({ ...DEFAULT_DXF_EXPORT });
  saved.length = 0;
  urlProto.createObjectURL = (b) => { saved.push(b); return 'blob:test'; };
  urlProto.revokeObjectURL = () => {};
  // happy-dom has no layout, so `getScreenCTM` is missing and the DXF walker writes nothing: give every element the identity.
  proto.getScreenCTM = () => new DOMMatrix();
});
afterEach(() => {
  act(() => cancelCommand());
  cleanup();
  urlProto.createObjectURL = own.create;
  urlProto.revokeObjectURL = own.revoke;
  if (ownCtm) Object.defineProperty(proto, 'getScreenCTM', ownCtm);
  else delete proto.getScreenCTM;
});

const named = (ui: HTMLElement, label: string) => [...ui.querySelectorAll('button')].find((b) => b.textContent?.trim() === label);

function choose(select: HTMLSelectElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')?.set;
  assert.ok(setter);
  act(() => {
    setter.call(select, value);
    select.dispatchEvent(new window.Event('change', { bubbles: true }));
  });
}

/** A 10 m external wall in a viewport, put on the sheet's paper where a drawn model would have it. */
function addWall(ui: HTMLElement): void {
  const paper = ui.querySelector('svg[data-sheet-id]') as SVGSVGElement;
  const g = document.createElementNS(NS, 'g');
  g.setAttribute('data-dxf-frame', '100 100 20');
  const line = document.createElementNS(NS, 'line');
  for (const [k, v] of Object.entries({ x1: '100', y1: '100', x2: '300', y2: '100', style: 'stroke:#000000', 'data-dxf-layer': 'CUT', 'data-dxf-class': 'IfcWallStandardCase', 'data-dxf-external': '1' })) line.setAttribute(k, v);
  g.appendChild(line);
  paper.appendChild(g);
}

describe('the Export button of a stepped-into sheet (#1055), its DXF options grouped apart from the SVG', () => {
  function mount(): HTMLElement {
    const sheet = useProjectStore.getState().sheets[1];
    return render(<SteppedSheet sheet={sheet} extent={HOUSE} proposals={[]} initialFocus={null} onBack={() => {}} onStep={() => {}} />);
  }

  it('opens the options first and writes nothing until Export is pressed', () => {
    const ui = mount();
    act(() => click(named(ui, 'Export')!));
    assert.equal(saved.length, 0);
    assert.ok(ui.querySelector('aside[aria-label="Export"]'));
    // The DXF options sit under their own DXF line, so they plainly don't change the SVG; the SVG button is outside it.
    const dxf = ui.querySelector('aside section[aria-label="DXF"]');
    assert.ok(dxf, 'a DXF group');
    assert.equal(dxf.querySelectorAll('select').length, ui.querySelectorAll('aside select').length);
    assert.ok(named(dxf as HTMLElement, 'Export DXF'));
    assert.equal(named(dxf as HTMLElement, 'Export SVG'), undefined);
    // Layers, units, and how a material pattern is written (a HATCH, or strokes for FreeCAD).
    assert.deepEqual([...ui.querySelectorAll('aside select')].map((s) => (s as HTMLSelectElement).value), ['pen', 'paper', 'pattern']);
  });

  it('exports the sheet as one SVG, as drawn, from the same card', async () => {
    const ui = mount();
    addWall(ui);
    act(() => click(named(ui, 'Export')!));
    act(() => click(named(ui, 'Export SVG')!));
    assert.equal(saved.length, 1);
    assert.equal(saved[0].type, 'image/svg+xml');
    const text = await saved[0].text();
    assert.match(text, /^(<\?xml[^>]*>\s*)?<svg[\s>]/);
    assert.match(text, /x2="300"/, 'the drawn wall is in the file');
    assert.equal(ui.querySelector('aside[aria-label="Export"]'), null);
  });

  it('exports in model units with layers by element when those are chosen', async () => {
    const ui = mount();
    addWall(ui);
    act(() => click(named(ui, 'Export')!));
    const [layers, units] = [...ui.querySelectorAll('aside select')] as HTMLSelectElement[];
    choose(layers, 'element');
    choose(units, 'model');
    act(() => click(named(ui, 'Export DXF')!));
    // The sheet draws more than one view, so its working files (one per view) are one ZIP: one click, one download.
    assert.equal(saved.length, 1);
    const files = Object.entries(unzipSync(new Uint8Array(await saved[0].arrayBuffer())));
    assert.ok(files.length > 1 && files.every(([name]) => name.endsWith('.dxf')), files.map(([name]) => name).join(', '));
    const texts = files.map(([, data]) => new TextDecoder('latin1').decode(data));
    for (const text of texts) assert.match(text, /\$INSUNITS\s+70\s+6\b/);
    assert.equal(texts.filter((text) => /A-WALL-EXTR/.test(text)).length, 1, 'the wall is in its own view\'s file only');
    assert.equal(ui.querySelector('aside[aria-label="Export"]'), null);
  });

  it('still writes the print file (paper millimetres, layers by pen) when the options are left alone', async () => {
    const ui = mount();
    addWall(ui);
    act(() => click(named(ui, 'Export')!));
    act(() => click(named(ui, 'Export DXF')!));
    const file = new TextDecoder('latin1').decode(await saved[0].arrayBuffer());
    assert.match(file, /\$INSUNITS\s+70\s+4\b/);
    assert.ok(!file.includes('A-WALL-EXTR'));
  });
});
