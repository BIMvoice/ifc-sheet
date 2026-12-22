/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The contours of a site far from the origin are cut and labelled at heights of the model, not of the render frame.
 *
 * A model far from the origin is rebased by the wasm geometry pass: its meshes' y is `ifcZ - originShift.y - rtc.z`
 * (`storey-origin.ts`), its `originShift` is then 0 and the whole height is in `wasmRtcOffset.z`. The terrain here: a 19 x 10 m
 * slope rising 0.1 m per metre of x from 0.03 m in the render frame, with an RTC offset Z of 448.9 m, so 448.93 m to 450.83 m in
 * the model. Its 0.5 m contours are at 449.0, 449.5, 450.0 and 450.5 m (x = 0.7, 5.7, 10.7, 15.7), and 450.0, a multiple of
 * 2.5 m, is the major one that carries the label.
 *
 * `withModelContours` is what the headless sheets (`set-sheets.ts`: `ifcsheet build`, its PDF and DXF) and the app's site plans
 * (`view-contours.ts`) call. Before it, both handed `withContours` only `originShift.y` (0 here): the contours came out at 0.5, 1.0
 * and 1.5 (x = 4.7, 9.7, 14.7), none of them major, so the sheet printed no height at all. Put `originShift.y` back in place of
 * `renderHeightDatum` inside `withModelContours` and every assertion of the first two tests below breaks.
 */

import { describe, expect, it } from 'vitest';
import { createSectionConfig, type Drawing2D, type DrawingLine } from '@ifc-lite/drawing-2d';
import type { RenderFrameInfo } from '@ifc-lite/geometry/world-frame';
import { grid } from './__fixtures__/contour-grid.js';
import { dxfText } from './__fixtures__/dxf-text.js';
import { withContours, withModelContours } from './contour-drawing.js';
import { CONTOUR_IFC_TYPE, contourLabelsOf, layoutContourLabels } from './contour-labels.js';
import type { PlanProjectView, ProjectDocument } from './document.js';
import { sheetGraphic } from './sheet-graphic.js';

const RTC_Z = 448.9;
/** The frame of a model the wasm pass rebased: no origin shift of its own, the offset in IFC axes (Z up). */
const georeferenced: RenderFrameInfo = { originShift: { x: 0, y: 0, z: 0 }, wasmRtcOffset: { x: 500000, y: 6000000, z: RTC_Z } };

const slope = grid(19, 10, (x) => 0.1 * x + 0.03);
const site: PlanProjectView = { id: 'site', name: 'Site', createdAt: 0, kind: 'plan', level: { name: 'Ground', elevation: 0, storeyGlobalIds: [] }, cutHeight: 1.2, site: true, contourInterval: 0.5 };
const empty = (): Drawing2D => ({
  config: createSectionConfig('y', 1.2), lines: [], cutPolygons: [], projectionPolygons: [], bounds: { min: { x: 0, y: 0 }, max: { x: 1, y: 1 } },
  stats: { cutLineCount: 0, projectionLineCount: 0, hiddenLineCount: 0, silhouetteLineCount: 0, polygonCount: 0, totalTriangles: 0, processingTimeMs: 0 },
});
const contourLinesOf = (d: Drawing2D): DrawingLine[] => d.lines.filter((l) => l.ifcType === CONTOUR_IFC_TYPE);
const xsOf = (d: Drawing2D): number[] => [...new Set(contourLinesOf(d).map((l) => Math.round(l.line.start.x * 10) / 10))].sort((a, b) => a - b);

describe('the contours of a site far from the origin', () => {
  const contoured = withModelContours(empty(), site, [slope], georeferenced);

  it('are cut at whole intervals of the model height, the RTC offset\'s Z included, and the major one is labelled with it', () => {
    expect(xsOf(contoured)).toEqual([0.7, 5.7, 10.7, 15.7]);
    const heights = contourLabelsOf(contoured).map((l) => l.height);
    expect(heights.length).toBeGreaterThan(0);
    expect(new Set(heights)).toEqual(new Set([450]));
    expect(new Set(layoutContourLabels(contoured, 100, 'en').texts.map((t) => t.text))).toEqual(new Set(['450.00']));
  });

  it('print the model height on the sheet and in its DXF', () => {
    const doc: ProjectDocument = { name: 'p', models: [], views: [site], sheets: [{ id: 's', number: 'A-1', name: 'Site', createdAt: 0, viewports: [{ id: 'v', viewId: 'site', x: 210, y: 148, scale: 200, width: 0, height: 0, center: null }] }] };
    const sheet = sheetGraphic(doc.sheets[0], doc, new Map([['site', contoured]]));
    expect(sheet.texts.filter((t) => t.text === '450.00').length).toBeGreaterThan(0);
    expect(dxfText(sheet)).toContain('450.00');
  });

  it('of a model near the origin are what they were: no shift, or only the viewer\'s own, gives the same drawing as before', () => {
    // A frame with nothing taken off adds nothing (`modelHeightOf` returns the render height as it is), so the golden sheets of
    // models near the origin, which carry no RTC offset, do not move.
    const plain = withContours(empty(), site, [slope]);
    expect(withModelContours(empty(), site, [slope], { originShift: { x: 0, y: 0, z: 0 } })).toEqual(plain);
    expect(withModelContours(empty(), site, [slope], null)).toEqual(plain);
    expect(xsOf(plain)).toEqual([4.7, 9.7, 14.7]);
    // The viewer's own shift (a large model the wasm pass did not rebase) was already added back, and still is.
    expect(withModelContours(empty(), site, [slope], { originShift: { x: 0, y: 2, z: 0 } })).toEqual(withContours(empty(), site, [slope], 2));
  });
});
