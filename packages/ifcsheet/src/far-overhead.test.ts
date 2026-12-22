/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Milestone 1 review (#557): a sample model's underground tank plan drew the outside road dashed, 13 m from the two tanks it cuts, and
 * was framed 70 m wide. The road is the lowest element of the storey above, so the overhead band, which ends at that storey's
 * floor, reaches its underside. A plan leaves out an element it sees overhead whose footprint lies wholly farther than
 * `OVERHEAD_REACH_M` from the box of what it cuts; what stands beside or over the cut stays.
 */

import { describe, expect, it } from 'vitest';
import { DEFAULT_SECTION_CONFIG, type Drawing2D, type DrawingLine, type DrawingPolygon } from '@ifc-lite/drawing-2d';
import { drawingWithoutFarOverhead, OVERHEAD_REACH_M } from './view-cut-options.js';
import { tableMeasure } from './dimall/measure.js';
import type { ProjectSheet, ProjectView, SheetViewport } from './document.js';
import { sectionPlaneThrough } from './section-plane.js';
import { crossReferenceMarks } from './cross-ref/plan.js';

const overhead = (entityId: number, x0: number, x1: number, y = 0): DrawingLine => ({
  line: { start: { x: x0, y }, end: { x: x1, y } }, category: 'projection', visibility: 'hidden', entityId, ifcType: 'IfcSlab', modelIndex: 0, depth: 0,
});

// A tank cut 5 m square at the origin.
const tank: DrawingPolygon = {
  polygon: { outer: [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 5 }, { x: 0, y: 5 }], holes: [] }, ifcType: 'IfcTank', entityId: 1, modelIndex: 0, isCut: true,
} as DrawingPolygon;

const drawing = (lines: DrawingLine[], cut: DrawingPolygon[] = [tank]): Drawing2D => ({
  config: { ...DEFAULT_SECTION_CONFIG, plane: { axis: 'y', position: -1.6, flipped: false } },
  lines, cutPolygons: cut, projectionPolygons: [], bounds: { min: { x: -20, y: 0 }, max: { x: 5, y: 5 } },
  stats: { cutLineCount: 0, projectionLineCount: lines.length, hiddenLineCount: 0, silhouetteLineCount: 0, polygonCount: cut.length, totalTriangles: 0, processingTimeMs: 0 },
});

describe('what a plan sees overhead far from what it cuts (#557)', () => {
  it('leaves out an element lying wholly beyond the reach, and frames the plan on what is left', () => {
    const road = overhead(2, -20, -13);
    const out = drawingWithoutFarOverhead(drawing([road, overhead(3, 1, 4)]));
    expect(out.lines.map((l) => l.entityId)).toEqual([3]);
    expect(out.bounds).toEqual({ min: { x: 0, y: 0 }, max: { x: 5, y: 5 } });
  });

  it('keeps an element within the reach, one reaching into it, and one over the cut', () => {
    const eaves = overhead(4, -OVERHEAD_REACH_M + 0.1, -0.5);
    const long = overhead(5, -30, 1);
    const over = overhead(6, 1, 4, 2);
    const kept = drawingWithoutFarOverhead(drawing([eaves, long, over]));
    expect(kept.lines.map((l) => l.entityId)).toEqual([4, 5, 6]);
  });

  it('keeps what it sees below or in front of the cut, however far, and every line of a plan that cuts nothing', () => {
    const below = { ...overhead(7, -20, -13), depth: 0.8 };
    const visible = { ...overhead(8, -20, -13), visibility: 'visible' as const };
    expect(drawingWithoutFarOverhead(drawing([below, visible])).lines).toHaveLength(2);
    const nothingCut = drawing([overhead(2, -20, -13)], []);
    expect(drawingWithoutFarOverhead(nothingCut)).toBe(nothingCut);
  });
});

// The section lines a plan carries follow its drawing's extent (`sectionLineMarks` clips them to its bounds), so they follow this rule too.
const plan = { id: 'plan', kind: 'plan', name: 'Tanks', createdAt: 0, scale: 100, cutHeight: 1.2, level: { name: 'B1', elevation: -2.8, storeyGlobalIds: [] } } as ProjectView;
const sectionAt = (x: number): ProjectView => ({
  id: 'sec', kind: 'section', name: 'Section A-A', createdAt: 0,
  // A line running north-south at world x (world z is the drawing's y).
  plane: { axis: 'front', offset: 0, flipped: false, custom: sectionPlaneThrough({ x, y: 0, z: 0 }, { x, y: 0, z: 1 }, { x: x + 1, y: 0, z: 0 })! },
} as ProjectView);
const vp = (id: string, viewId: string): SheetViewport => ({ id, viewId, x: 100, y: 100, scale: 100, width: 0, height: 0, center: null });
const sheets: ProjectSheet[] = [{ id: 's1', number: 'A-101', name: 'A-101', createdAt: 0, viewports: [vp('p', 'plan')] }, { id: 's3', number: 'A-301', name: 'A-301', createdAt: 0, viewports: [vp('s', 'sec')] }];
const sectionLines = (bounds: Drawing2D['bounds'], x: number) => crossReferenceMarks({ drafts: [], view: plan, views: [plan, sectionAt(x)], sheets, groundPlanId: undefined, bounds, viewportScale: 100, measure: tableMeasure })
  .filter((d) => d.params['o.lineType'] === 'dashdot' && d.shape.type === 'line');

describe('the section lines on a plan without what it sees far overhead (#557)', () => {
  const before = drawing([overhead(2, -20, -13), overhead(3, 1, 4)]);
  const after = drawingWithoutFarOverhead(before);

  it('are drawn where the section passes over what the plan draws: through the tanks it cuts, as before', () => {
    expect(sectionLines(before.bounds, 2)).toHaveLength(1);
    expect(sectionLines(after.bounds, 2)).toHaveLength(1);
  });

  it('are not drawn where the section passes only over the road left out', () => {
    expect(sectionLines(before.bounds, -16), 'the road framed the plan, so the section crossed it').toHaveLength(1);
    expect(sectionLines(after.bounds, -16)).toEqual([]);
  });
});
