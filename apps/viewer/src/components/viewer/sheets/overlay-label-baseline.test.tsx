/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * An overlay's labels (a grid axis's letter in its bubble, a roof's pitch, a contour's height) are centred on their point by
 * their baseline (`OverlayPaths.tsx`, the engine's `centredTextDrop`). `dominant-baseline` centred them on screen only:
 * svg2pdf 2.9 does not read it and the DXF walker sets the TEXT's baseline at the element's `y`, so both issued them too high.
 */

import '../../../test/setup-dom.js';
import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanup, render } from '../../../test/render.js';
import { drawingToScreen } from '@/drafting/frame';
import type { PlanOverlay } from '@/project/plan-overlays';
import type { ProjectSheet } from '@/project/types';
import { OverlayPaths } from './OverlayPaths';
import { sheetSvgText } from './sheet-export';
import { sheetDxf } from './sheet-dxf';

afterEach(cleanup);

const sheet: ProjectSheet = { id: 's', number: 'A-101', name: 'Plan', createdAt: 0, paper: 'A1', orientation: 'landscape' };
const PAPER_H = 594;
const LABEL_MM = 2.5;
const TRANSFORM = { x: 100, y: 100, scale: 10 };
const AT = { x: 2, y: 1 };
/** A roof's slope arrow with its pitch label, as `roofOverlays` makes one. */
const OVERLAY: PlanOverlay = { layer: 'ROOF', width: 0.18, shapes: [{ type: 'line', a: { x: 0, y: 0 }, b: { x: 4, y: 0 } }], texts: [{ at: AT, text: 'P30' }] };

function mountSheet(): SVGSVGElement {
  const container = render(
    <svg viewBox="0 0 841 594" width="841" height="594">
      <OverlayPaths overlays={[OVERLAY]} transform={TRANSFORM} axis="down" />
    </svg>,
  );
  return container.querySelector('svg') as unknown as SVGSVGElement;
}

/** The y (group 20) of the TEXT whose value (group 1) is `value`, in the file's ENTITIES. */
function textY(dxf: string, value: string): number | undefined {
  const lines = dxf.split(/\r?\n/);
  let inEntities = false, type = '', y: number | undefined, found: number | undefined;
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = lines[i].trim(), v = lines[i + 1].trim();
    if (code === '2' && v === 'ENTITIES') inEntities = true;
    else if (code === '0' && v === 'ENDSEC') inEntities = false;
    else if (!inEntities) continue;
    else if (code === '0') { type = v; y = undefined; }
    else if (type === 'TEXT' && code === '20') y = Number(v);
    else if (type === 'TEXT' && code === '1' && v === value) found = y;
  }
  return found;
}

describe('an overlay label in the issued set', () => {
  it('is not centred by an attribute the PDF writer does not read', () => {
    // The issued PDF is drawn from this text by svg2pdf, which has no `dominant-baseline`.
    assert.doesNotMatch(sheetSvgText(mountSheet(), sheet), /dominant-baseline/);
  });

  it('stands in the DXF with its baseline under the point it is centred on, about a third of its height', () => {
    const svg = mountSheet();
    // happy-dom has no layout: the identity mapping an SVG in millimetres has, and the styles the attributes carry (as `grid-sheet.test.tsx`).
    Object.defineProperty(svg, 'getScreenCTM', { value: () => new DOMMatrix() });
    for (const el of Array.from(svg.querySelectorAll('*'))) Object.defineProperty(el, 'getScreenCTM', { value: () => new DOMMatrix() });
    const realStyle = globalThis.getComputedStyle;
    globalThis.getComputedStyle = ((el: Element) => ({ stroke: el.getAttribute('stroke') ?? 'none', fill: el.getAttribute('fill') ?? '#000', fontSize: el.getAttribute('font-size') ?? '2.5', textAnchor: el.getAttribute('text-anchor') ?? 'start' })) as never;
    let dxf: string;
    try { dxf = new TextDecoder().decode(sheetDxf(svg, sheet)); } finally { globalThis.getComputedStyle = realStyle; }
    const y = textY(dxf, 'P30');
    assert.ok(y !== undefined, 'the label is a TEXT of the file');
    // Paper millimetres from the top, as the sheet draws: the point the label is centred on, and where the DXF sets its baseline.
    const centre = drawingToScreen(AT, TRANSFORM, 'down').y;
    const below = (PAPER_H - y) - centre;
    assert.ok(below > 0.25 * LABEL_MM && below < 0.45 * LABEL_MM, `the baseline is ${below.toFixed(3)} mm under the label's centre; a 2.5 mm label centred on it has it 0.6 to 1.1 mm under`);
  });
});
