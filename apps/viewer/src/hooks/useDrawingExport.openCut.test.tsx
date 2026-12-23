/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A cut outline that does not close has no fill (`open-outlines.ts` of `@ifc-lite/drawing-2d`), and the panel's exports draw
 * cut outlines from the fills. So they draw the cut lines marked `unfilled` as lines, in the cut's width, also where the
 * element has a closed loop beside the open one; every other cut line stays the outline of its fill and is not drawn twice.
 */

import '@/test/setup-dom.js';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import {
  DEFAULT_NORTH_ARROW, DEFAULT_SCALE_BAR, FRAME_PRESETS, GraphicOverrideEngine, PAPER_SIZE_REGISTRY, TITLE_BLOCK_PRESETS, calculateViewportBounds,
  type Drawing2D, type DrawingLine, type DrawingSheet,
} from '@ifc-lite/drawing-2d';
import useDrawingExport from './useDrawingExport.js';

const cut = (x0: number, y0: number, x1: number, y1: number, unfilled?: true): DrawingLine => ({
  line: { start: { x: x0, y: y0 }, end: { x: x1, y: y1 } }, category: 'cut', visibility: 'visible', entityId: 1, ifcType: 'IfcWall', modelIndex: 0, depth: 0, ...(unfilled ? { unfilled } : {}),
});

/** One element: a closed square (its fill and its four cut lines) and, beside it, two sides of an outline that does not close. */
const DRAWING: Drawing2D = {
  config: { plane: { axis: 'y', position: 0, flipped: false }, projectionDepth: 10, includeHiddenLines: true, creaseAngle: 30, scale: 50 },
  lines: [cut(0, 0, 1, 0), cut(1, 0, 1, 1), cut(1, 1, 0, 1), cut(0, 1, 0, 0), cut(2, 0, 4, 0, true), cut(4, 0, 4, 1, true)],
  cutPolygons: [{ polygon: { outer: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }], holes: [] }, entityId: 1, ifcType: 'IfcWall', modelIndex: 0, isCut: true }],
  projectionPolygons: [],
  bounds: { min: { x: 0, y: 0 }, max: { x: 4, y: 1 } },
  stats: { cutLineCount: 6, projectionLineCount: 0, hiddenLineCount: 0, silhouetteLineCount: 0, polygonCount: 1, totalTriangles: 0, processingTimeMs: 0 },
};

function sheet(): DrawingSheet {
  const paper = PAPER_SIZE_REGISTRY.A3_LANDSCAPE;
  const frame = { style: 'professional' as const, ...FRAME_PRESETS.professional };
  const titleBlock = { ...TITLE_BLOCK_PRESETS.standard, fields: [], logo: null };
  return {
    id: 's', name: 'Sheet', paper, frame, titleBlock, scaleBar: { ...DEFAULT_SCALE_BAR }, scale: { name: '1:50', factor: 50, useCase: 'test' }, northArrow: { ...DEFAULT_NORTH_ARROW },
    viewportBounds: calculateViewportBounds(paper, frame, titleBlock), revisions: [],
  };
}

type Exports = ReturnType<typeof useDrawingExport>;

/** The text of the file `run` saves, taken where the download hands it to the browser. */
async function exported(type: string, sheetEnabled: boolean, run: (e: Exports) => void): Promise<string> {
  const seen: Exports[] = [];
  function Harness(): null {
    seen.push(useDrawingExport({
      drawing: DRAWING,
      displayOptions: { showHiddenLines: true, scale: 50, showScanSection: false, scanSectionOpacity: 0, scanSectionIncludeInExport: false },
      sectionPlane: { axis: 'down', position: 50, flipped: false },
      activePresetId: null, entityColorMap: new Map(), overridesEnabled: false, overrideEngine: new GraphicOverrideEngine(),
      measure2DResults: [], polygonArea2DResults: [], textAnnotations2D: [], cloudAnnotations2D: [],
      sheetEnabled, activeSheet: sheetEnabled ? sheet() : null, dxfUnderlays: [], ifcDataStore: null, coordinateInfo: undefined, scanSection: { points: [] },
    }));
    return null;
  }
  const createObjectURL = URL.createObjectURL;
  const root = createRoot(document.createElement('div'));
  try {
    const saved = new Promise<Blob>((resolve) => {
      URL.createObjectURL = (o: Blob | MediaSource) => { if (o instanceof Blob && o.type === type) resolve(o); return createObjectURL.call(URL, o); };
    });
    await act(async () => root.render(<Harness />));
    let blob: Blob | undefined;
    await act(async () => { run(seen[seen.length - 1]); blob = await saved; });
    return new TextDecoder('latin1').decode(await blob!.arrayBuffer());
  } finally {
    URL.createObjectURL = createObjectURL;
    await act(async () => root.unmount());
  }
}

/** The stroke widths of the lines in the SVG's group of drawing lines. */
const lineWidths = (svg: string) => [...(/<g id="drawing-lines">([\s\S]*?)<\/g>/.exec(svg)?.[1] ?? '').matchAll(/<line [^>]*stroke-width="([\d.]+)"/g)].map((m) => Number(m[1]));
const outlineWidth = (svg: string) => Number(/<g id="polygon-outlines">[\s\S]*?stroke-width="([\d.]+)"/.exec(svg)?.[1]);

describe('the exports of a cut outline that does not close', () => {
  for (const [name, onSheet] of [['the drawing', false], ['its sheet', true]] as const) {
    it(`the SVG of ${name} draws its cut lines, as wide as the outline of a fill, and no other cut line`, async () => {
      const svg = await exported('image/svg+xml', onSheet, (e) => e.handleExportSVG());
      const outline = outlineWidth(svg);
      assert.ok(outline > 0);
      assert.deepEqual(lineWidths(svg), [outline, outline]);
    });
  }

  it('the PDF draws them too, though the element has a fill beside them', async () => {
    const pdf = await exported('application/pdf', false, (e) => e.handleExportPDF());
    assert.equal(pdf.match(/ m\n[-\d. ]+ l\nS\n/g)?.length, 2);
  });
});
