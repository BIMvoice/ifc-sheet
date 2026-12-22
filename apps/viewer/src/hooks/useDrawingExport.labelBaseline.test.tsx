/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The measure, area and cloud labels of an exported drawing are centred by their baseline, not by `dominant-baseline`. */

import '@/test/setup-dom.js';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { GraphicOverrideEngine, type Drawing2D } from '@ifc-lite/drawing-2d';
import { useViewerStore } from '@/store';
import useDrawingExport from './useDrawingExport.js';

function emptyDrawing(): Drawing2D {
  return {
    config: { plane: { axis: 'z', position: 0, flipped: false }, projectionDepth: 10, includeHiddenLines: true, creaseAngle: 30, scale: 50 },
    lines: [], cutPolygons: [], projectionPolygons: [],
    bounds: { min: { x: 0, y: 0 }, max: { x: 4, y: 4 } },
    stats: { cutLineCount: 0, projectionLineCount: 0, hiddenLineCount: 0, silhouetteLineCount: 0, polygonCount: 0, totalTriangles: 0, processingTimeMs: 0 },
  };
}

// Held outside the component so a re-render hands the hook the same props: only the language can change what it writes.
const DRAWING = emptyDrawing();
const ENGINE = new GraphicOverrideEngine([]);
const COLORS = new Map<number, [number, number, number, number]>();
// The measure, the area and the cloud are all centred on y = 3.
const MEASURES = [{ id: 'm', start: { x: 0, y: 3 }, end: { x: 3.5, y: 3 }, distance: 3.5 }];
const AREAS = [{ id: 'p', points: [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 6 }, { x: 0, y: 6 }], area: 30, perimeter: 22 }];
const CLOUDS = [{ id: 'c', points: [{ x: 0, y: 2 }, { x: 4, y: 4 }], color: '#e53935', label: 'Rev A' }];
const OPTIONS = { showHiddenLines: true, scale: 50, showScanSection: false, scanSectionOpacity: 0, scanSectionIncludeInExport: false };
const PLANE = { axis: 'down' as const, position: 0, flipped: false };
const NO_ANNOTATIONS: never[] = [];
const NO_UNDERLAYS: never[] = [];
const SCAN = { points: [] };

function Harness({ onReady }: { onReady: (fn: () => void) => void }): null {
  const { handleExportSVG } = useDrawingExport({
    drawing: DRAWING,
    displayOptions: OPTIONS,
    sectionPlane: PLANE,
    activePresetId: null,
    entityColorMap: COLORS,
    overridesEnabled: false,
    overrideEngine: ENGINE,
    measure2DResults: MEASURES,
    polygonArea2DResults: AREAS,
    textAnnotations2D: NO_ANNOTATIONS,
    cloudAnnotations2D: CLOUDS,
    sheetEnabled: false,
    activeSheet: null,
    dxfUnderlays: NO_UNDERLAYS,
    ifcDataStore: null,
    coordinateInfo: undefined,
    scanSection: SCAN,
  });
  onReady(handleExportSVG);
  return null;
}

/** Runs the real `handleExportSVG` and returns the SVG text it produced. */
async function exportSvg(): Promise<string> {
  useViewerStore.setState({ models: new Map() });
  const container = document.createElement('div');
  document.body.appendChild(container);
  let root: Root | null = null;
  let exportFn: (() => void) | null = null;
  const originalCreate = URL.createObjectURL;
  let resolveSvg!: (blob: Blob) => void;
  const svgBlob = new Promise<Blob>((resolve) => { resolveSvg = resolve; });
  URL.createObjectURL = function (obj: Blob | MediaSource): string {
    if (obj instanceof Blob && obj.type === 'image/svg+xml') resolveSvg(obj);
    return originalCreate.call(URL, obj);
  };
  try {
    await act(async () => {
      root = createRoot(container);
      root.render(<Harness onReady={(fn) => { exportFn = fn; }} />);
    });
    let blob: Blob | null = null;
    await act(async () => { exportFn!(); blob = await svgBlob; });
    return await (blob as unknown as Blob).text();
  } finally {
    URL.createObjectURL = originalCreate;
    if (root) await act(async () => { (root as Root).unmount(); });
    container.remove();
  }
}

describe('useDrawingExport SVG: centred labels', () => {
  it('stand with their baseline a third of their height under the point they are centred on', async () => {
    const svg = await exportSvg();
    assert.doesNotMatch(svg, /dominant-baseline/);
    const centre = Number(/<line x1="[^"]+" y1="([^"]+)"/.exec(svg)![1]);
    assert.equal(Math.abs(centre), 3);
    const texts = [...svg.matchAll(/<text [^>]*?\by="([^"]+)"[^>]*?font-size="([^"]+)"/g)];
    assert.equal(texts.length, 3);
    for (const [, y, size] of texts) assert.ok(Math.abs(Number(y) - centre - Number(size) / 3) < 1e-3, `${y} is not ${size}/3 under ${centre}`);
  });
});
