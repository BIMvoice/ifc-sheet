/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A view's own DXF is in model millimetres, so an overlay label (2.5 mm on paper) is the view's scale times as large, and
 * stands centred on its point as the sheet's DXF sets it. It was written about 1.8 mm high in the model.
 */

import '@/test/setup-dom.js';
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { PlanOverlay } from '@/project/plan-overlays';
import type { ProjectView } from '@/project/types';
import { viewDxf } from './view-dxf';

const view = { id: 'v', name: 'Plan', kind: 'plan', level: { name: 'Ground', elevation: 0, storeyGlobalIds: [] }, cutHeight: 1.2, auto: false, createdAt: 0, scale: 50 } as ProjectView;
const overlay: PlanOverlay = { layer: 'ROOF', width: 0.18, shapes: [{ type: 'line', a: { x: 0, y: 0 }, b: { x: 4, y: 0 } }], texts: [{ at: { x: 2, y: 0 }, text: 'P30' }] };

describe('an overlay label in a view\'s DXF', () => {
  // happy-dom has no layout or computed style: the identity mapping, and the styles the attributes carry (as `door-symbols.test.tsx`).
  const proto = SVGElement.prototype as unknown as { getScreenCTM?: () => DOMMatrix };
  const own = Object.getOwnPropertyDescriptor(proto, 'getScreenCTM');
  const realStyle = globalThis.getComputedStyle;
  before(() => {
    proto.getScreenCTM = () => new DOMMatrix();
    globalThis.getComputedStyle = ((el: Element) => ({
      stroke: el.getAttribute('stroke') ?? '', fill: el.getAttribute('fill') ?? '', fontSize: el.getAttribute('font-size') ?? '', textAnchor: el.getAttribute('text-anchor') ?? '',
    })) as unknown as typeof getComputedStyle;
  });
  after(() => {
    globalThis.getComputedStyle = realStyle;
    if (own) Object.defineProperty(proto, 'getScreenCTM', own);
    else delete proto.getScreenCTM;
  });

  it('has its paper size at the view\'s scale, centred on its point', () => {
    const dxf = new TextDecoder('latin1').decode(viewDxf({ view, drawing: null, axis: 'down', drafts: [], layers: [], extraPatterns: [], overlays: [overlay] }));
    const lines = dxf.split(/\r?\n/);
    let entity = '', y = NaN, height = NaN;
    const found: { y: number; height: number }[] = [];
    for (let i = 0; i + 1 < lines.length; i += 2) {
      const code = lines[i].trim(), value = lines[i + 1].trim();
      if (code === '0') entity = value;
      else if (entity !== 'TEXT') continue;
      else if (code === '20') y = Number(value);
      else if (code === '40') height = Number(value);
      else if (code === '1' && value === 'P30') found.push({ y, height });
    }
    assert.equal(found.length, 1);
    // 2.5 mm on paper at 1:50 is 125 mm of model; the DXF writes its cap height, 0.72 of that.
    assert.ok(Math.abs(found[0].height - 125 * 0.72) < 1e-6, `height ${found[0].height}`);
    // The point is on y = 0, and DXF y runs up: the baseline is a third of the size under it.
    assert.ok(Math.abs(found[0].y + 125 / 3) < 1e-3, `baseline ${found[0].y}`);
  });
});
