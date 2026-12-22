/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The app's site plan of a terrain far from the origin cuts and labels its contours at heights of the model, as the headless
 * sheets do (`withModelContours`, `set-sheets.ts`).
 *
 * A model far from the origin is rebased by the wasm geometry pass: its meshes' y is `ifcZ - originShift.y - rtc.z`, its
 * `originShift` is then 0 and the whole height is in `wasmRtcOffset.z`. The terrain here: a 19 x 10 m slope rising 0.1 m per metre
 * of x from 0.03 m in the render frame, with an RTC offset Z of 448.9 m, so 448.93 m to 450.83 m in the model. Its 0.5 m contours are
 * at 449.0, 449.5, 450.0 and 450.5 m: x = 0.7, 5.7, 10.7 and 15.7; 450.0 is the major one and carries the label.
 *
 * Before the fix `withViewContours` handed the engine only `originShift.y` (0 here): the contours came out at x = 4.7, 9.7 and 14.7
 * (0.5, 1.0, 1.5 m of the render frame) with no label, and the first test's `deepEqual` of the x positions breaks.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSectionConfig, type Drawing2D, type DrawingLine } from '@ifc-lite/drawing-2d';
import type { CoordinateInfo, MeshData } from '@ifc-lite/geometry';
import { CONTOUR_IFC_TYPE, contourLabelsOf, withModelContours } from '@bimvoice/ifcsheet';
import { withViewContours, type TerrainSource } from './view-contours';
import type { PlanProjectView } from './types';

/** A grid of 1 m cells, `y` the height at each vertex (x east, y up, z south), as the engine's `contour-grid.ts` fixture. */
function grid(nx: number, nz: number, y: (x: number) => number): MeshData {
  const positions: number[] = [];
  for (let z = 0; z <= nz; z++) for (let x = 0; x <= nx; x++) positions.push(x, y(x), z);
  const indices: number[] = [];
  const at = (x: number, z: number) => z * (nx + 1) + x;
  for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) indices.push(at(x, z), at(x + 1, z), at(x + 1, z + 1), at(x, z), at(x + 1, z + 1), at(x, z + 1));
  return { expressId: 7, ifcType: 'IfcGeographicElement', positions: new Float32Array(positions), normals: new Float32Array(positions.length), indices: new Uint32Array(indices), color: [0.4, 0.6, 0.3, 1] };
}

const RTC_Z = 448.9;
const box = { min: { x: 0, y: 0, z: 0 }, max: { x: 19, y: 2, z: 10 } };
/** The frame of a model the wasm pass rebased: no origin shift of its own, the offset in IFC axes (Z up). */
const georeferenced: CoordinateInfo = { originShift: { x: 0, y: 0, z: 0 }, originalBounds: box, shiftedBounds: box, hasLargeCoordinates: false, wasmRtcOffset: { x: 500000, y: 6000000, z: RTC_Z } };
/** A model near the origin: nothing taken off. */
const nearOrigin: CoordinateInfo = { originShift: { x: 0, y: 0, z: 0 }, originalBounds: box, shiftedBounds: box, hasLargeCoordinates: false };

const line: DrawingLine = { line: { start: { x: 0, y: 0 }, end: { x: 1, y: 1 } }, category: 'cut', visibility: 'visible', entityId: 1, ifcType: 'Unknown', modelIndex: 0, depth: 0 };
const cut = (): Drawing2D => ({
  config: createSectionConfig('y', 1.5), lines: [line], cutPolygons: [], projectionPolygons: [], bounds: { min: { x: 0, y: 0 }, max: { x: 19, y: 10 } },
  stats: { cutLineCount: 1, projectionLineCount: 0, hiddenLineCount: 0, silhouetteLineCount: 0, polygonCount: 0, totalTriangles: 0, processingTimeMs: 0 },
});
const site: PlanProjectView = { id: 'p', name: 'Site plan', createdAt: 0, kind: 'plan', level: { name: 'Plan', elevation: 0, storeyGlobalIds: [] }, cutHeight: 1.5, site: true, contourInterval: 0.5 };

const terrain = grid(19, 10, (x) => 0.1 * x + 0.03);
const models: ReadonlyMap<string, TerrainSource> = new Map([['terrain', { landXmlDocument: {}, geometryResult: { meshes: [terrain] } }]]);
const xsOf = (d: Drawing2D): number[] => [...new Set(d.lines.filter((l) => l.ifcType === CONTOUR_IFC_TYPE).map((l) => Math.round(l.line.start.x * 10) / 10))].sort((a, b) => a - b);

describe('the contours of a site far from the origin, on the app\'s site plan', () => {
  it('are cut at whole intervals of the model height, the RTC offset\'s Z included, and labelled with it', () => {
    const drawn = withViewContours(cut(), site, models, { meshes: [terrain], coordinateInfo: georeferenced });
    assert.deepEqual(xsOf(drawn), [0.7, 5.7, 10.7, 15.7]);
    const heights = contourLabelsOf(drawn).map((l) => l.height);
    assert.ok(heights.length > 0, 'the major contour carries a label');
    assert.deepEqual([...new Set(heights)], [450]);
  });

  it('are the contours the headless sheets draw for the same model (`withModelContours`)', () => {
    const app = withViewContours(cut(), site, models, { meshes: [terrain], coordinateInfo: georeferenced });
    const engine = withModelContours(cut(), site, [terrain], georeferenced);
    assert.deepEqual(app.lines, engine.lines);
    assert.deepEqual(contourLabelsOf(app), contourLabelsOf(engine));
  });

  it('of a model near the origin are where they always were', () => {
    const drawn = withViewContours(cut(), site, models, { meshes: [terrain], coordinateInfo: nearOrigin });
    assert.deepEqual(xsOf(drawn), [4.7, 9.7, 14.7]);
    assert.deepEqual(withViewContours(cut(), site, models, { meshes: [terrain] }).lines, drawn.lines);
  });
});
