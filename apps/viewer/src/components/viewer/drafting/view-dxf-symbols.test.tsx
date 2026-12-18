/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The drafting view's own DXF draws each segment once, as the view's sheets do (#1114): a door's or window's symbol line on a wall's
 * cut line is the wall's, a hidden line under a symbol's solid line goes, and a symbol's closed frame stays one object on its layer.
 */

import '@/test/setup-dom.js';
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { cleanup, render } from '@/test/render.js';
import type { Drawing2D, DrawingLine } from '@ifc-lite/drawing-2d';
import type { ProjectView } from '@/project/types';
import type { PlanOverlay } from '@/project/plan-overlays';
import { ViewSvg } from './view-dxf';

const view = { id: 'v', name: 'Plan', kind: 'plan', level: { name: 'Ground', elevation: 0, storeyGlobalIds: [] }, cutHeight: 1.2, auto: false, createdAt: 0, scale: 100 } as ProjectView;
const line = (ax: number, ay: number, bx: number, by: number, category: 'cut' | 'hidden'): DrawingLine =>
  ({ line: { start: { x: ax, y: ay }, end: { x: bx, y: by } }, category, visibility: category === 'hidden' ? 'hidden' : 'visible', entityId: 1, ifcType: 'IfcWall', modelIndex: 0, depth: 0 }) as DrawingLine;
const drawing = {
  bounds: { min: { x: 0, y: 0 }, max: { x: 5, y: 2 } },
  config: { plane: { axis: 'y', position: 1.2, flipped: false }, projectionDepth: 0, includeHiddenLines: true, creaseAngle: 30, scale: 1 },
  // A wall's cut line along y 0, and a hidden edge along y 1.
  lines: [line(0, 0, 2, 0, 'cut'), line(0, 1, 2, 1, 'hidden')], cutPolygons: [], projectionPolygons: [],
  stats: { cutLineCount: 1, projectionLineCount: 0, hiddenLineCount: 1, silhouetteLineCount: 0, polygonCount: 0, totalTriangles: 0, processingTimeMs: 0 },
} as unknown as Drawing2D;
// A door's symbol: a jamb line on the wall's cut line, a sill over the hidden edge, and a window's closed frame on its own.
const symbols: PlanOverlay = {
  layer: 'SYMBOLS', width: 0.13, ifcType: 'IfcDoor',
  shapes: [
    { type: 'line', a: { x: 0.5, y: 0 }, b: { x: 1.5, y: 0 } },
    { type: 'line', a: { x: 0, y: 1 }, b: { x: 2, y: 1 } },
    { type: 'polyline', closed: true, pts: [{ x: 3, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 0.2 }, { x: 3, y: 0.2 }] },
  ],
};

/** The segments the view's SVG (what its DXF is written from) draws on each DXF layer: a path's `M` starts a run, its `L`s follow. */
function segmentsByLayer(root: Element): Map<string, string[][]> {
  const out = new Map<string, string[][]>();
  for (const el of root.querySelectorAll('[data-dxf-layer]')) {
    const layer = el.getAttribute('data-dxf-layer')!;
    const paths = el.tagName.toLowerCase() === 'path' ? [el] : [...el.querySelectorAll('path')];
    for (const p of paths) for (const run of (p.getAttribute('d') ?? '').split('M').filter((r) => r.trim())) {
      (out.get(layer) ?? out.set(layer, []).get(layer)!).push(run.trim().split(/[LZ]/).map((x) => x.trim()).filter(Boolean));
    }
  }
  return out;
}

describe('a view\'s own DXF draws each segment once (#1114)', () => {
  afterEach(() => cleanup());

  it('leaves the jamb to the wall\'s cut line and drops the hidden edge under the sill, and keeps the frame whole', () => {
    const ui = render(<ViewSvg view={view} drawing={drawing} axis="down" drafts={[]} layers={[]} extraPatterns={[]} overlays={[symbols]} symbols={null} />);
    const layers = segmentsByLayer(ui);
    const runs = (layer: string) => [...layers].filter(([l]) => l.includes(layer)).flatMap(([, r]) => r);
    assert.deepEqual(runs('HIDDEN'), [], 'the hidden edge under the sill');
    assert.equal(runs('CUT').length, 1, `the wall's cut line: ${JSON.stringify([...layers])}`);
    // The sill (one segment) and the frame (one closed outline); the jamb on the cut line is gone.
    const symbolRuns = runs('SYMBOLS').map((r) => r.length).sort((a, b) => a - b);
    assert.equal(symbolRuns.length, 2, `symbol runs: ${JSON.stringify(runs('SYMBOLS'))}`);
    assert.equal(symbolRuns[0], 2, 'the sill');
    assert.ok(symbolRuns[1] >= 4, `the frame is one outline: ${JSON.stringify(runs('SYMBOLS'))}`);
  });
});
