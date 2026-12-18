/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { textWidthEm, viewCentre, type ModelExtent } from '@bimvoice/ifcsheet';
import { cleanup, render } from '@/test/render.js';
import { patchViewDrawing, useViewDrawings } from '@/project/view-drawings';
import { resetProject, useProjectStore } from '@/project/project-store';
import { publishSetExtent } from '@/project/set-extent';
import type { ProjectSheet, ProjectView } from '@/project/types';
import { SheetPaper } from './SheetPaper';
import { useSheetContent } from './useSheetContent';

/**
 * A view's title stays within its viewport's frame, as the engine's does (`viewTitleLayout`'s `slot`). The federated pair's Section
 * A-A draws one wall at the right of a frame as wide as the building, and its title, started under that wall, ran over the title of
 * the view beside it. Here a plan whose only element is a 0.2 m strip at the right of a 12 m building.
 */

const extent: ModelExtent = { min: { x: -6, y: 0, z: -4 }, max: { x: 6, y: 3, z: 4 } };
const plan = { id: 'p', kind: 'plan', name: 'A rather long plan name', createdAt: 0, level: { name: 'L0', elevation: 0, storeyGlobalIds: [] }, cutHeight: 1.2 } as ProjectView;
const centre = viewCentre(plan, extent) ?? { x: 0, y: 0 };
const ring = (x0: number, y0: number, x1: number, y1: number) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const drawing = {
  bounds: { min: { x: 5.8, y: -4 }, max: { x: 6, y: 4 } },
  config: { plane: { axis: 'y', position: 1.2, flipped: false }, projectionDepth: 0, includeHiddenLines: false, creaseAngle: 30, scale: 1 },
  lines: [],
  cutPolygons: [{ polygon: { outer: ring(5.8, -4, 6, 4), holes: [] }, entityId: 3, ifcType: 'IfcWall', modelIndex: 0, isCut: true }],
  projectionPolygons: [],
  stats: { cutLineCount: 0, projectionLineCount: 0, hiddenLineCount: 0, silhouetteLineCount: 0, polygonCount: 1, totalTriangles: 0, processingTimeMs: 0 },
} as unknown as Drawing2D;
const sheet: ProjectSheet = {
  id: 's', number: 'A-101', name: 'Plans', createdAt: 0, paper: 'A3', orientation: 'landscape',
  viewports: [{ id: 'vp', viewId: 'p', x: 200, y: 140, scale: 50, width: 0, height: 0, center: centre }],
};

function Sheet() {
  const s = useProjectStore((st) => st.sheets[0]);
  const { content } = useSheetContent(s);
  return <SheetPaper sheet={s} projectName="Pair" content={content} layers={[]} extraPatterns={[]} selectedViewportId={null} pxPerMm={1} />;
}

beforeEach(() => {
  resetProject();
  useViewDrawings.setState({ byView: {} });
  useProjectStore.setState({ views: [plan], sheets: [sheet] });
  patchViewDrawing('p', { status: 'ready', drawing });
  publishSetExtent(extent);
});
afterEach(() => {
  cleanup();
  publishSetExtent(null);
});

describe('a view title within its viewport\'s frame', () => {
  it('ends at the frame\'s right edge, not past it, when the drawing is a narrow strip at that edge', () => {
    const ui = render(<Sheet />);
    const clip = ui.querySelector('g[data-viewport-id="vp"] clipPath rect');
    assert.ok(clip, 'the viewport clips its drawing');
    const right = Number(clip.getAttribute('x')) + Number(clip.getAttribute('width'));
    const title = [...ui.querySelectorAll('text[data-dxf-layer="VIEWPORT-LABELS"]')].find((t) => t.textContent?.includes('A rather long plan name'));
    assert.ok(title, 'the title is printed');
    const end = Number(title.getAttribute('x')) + textWidthEm(title.textContent ?? '') * 3.5;
    assert.ok(end <= right + 0.01, `the title ends at ${end.toFixed(1)} mm, the frame at ${right.toFixed(1)} mm`);
  });
});
