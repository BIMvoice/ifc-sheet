/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** A DXF underlay's justified text in the SVG stands by its baseline: no `dominant-baseline`, which not every reader knows. */

import '@/test/setup-dom.js';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { DxfUnderlayRenderData } from '@/hooks/useDxfUnderlay';
import { buildDxfUnderlaySvg } from './drawing-vector-underlays';

const SIZE = 3;
const text = (valign: 'baseline' | 'bottom' | 'middle' | 'top') =>
  ({ x: 2, y: 10, dirX: 1, dirY: 0, height: SIZE, text: valign, color: '#000000', align: 'left' as const, valign });
const underlay: DxfUnderlayRenderData = { id: 'u', opacity: 1, lines: [], fills: [], texts: [text('baseline'), text('bottom'), text('middle'), text('top')] };

describe('a DXF underlay text in the SVG', () => {
  it('is placed by its baseline for every vertical justification', () => {
    const svg = buildDxfUnderlaySvg([underlay], (x, y) => ({ x, y }), (mm) => mm, 1, (s) => s);
    assert.doesNotMatch(svg, /dominant-baseline/);
    const ys = [...svg.matchAll(/<text [^>]*?\by="([^"]+)"/g)].map((m) => Number(m[1]));
    // Baseline on the anchor; bottom-attached with its descenders above it (a fifth of the size); middle a third of the size below
    // it; top-attached its ascent below it (0.9 of the size), where `text-before-edge` stood it in Arial.
    assert.deepEqual(ys, [10, 9.4, 11, 12.7]);
  });
});
