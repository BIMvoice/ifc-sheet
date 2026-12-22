/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Audit 2026-12-22.
 *
 * The engine's sheet (`sheetGraphic`, what `ifcsheet build --project` and the MCP export print) states the sheet's scale with
 * `sheetScaleLine(sheet, doc.views)` (sheet-graphic.ts, the title block and the notes' lookup): no `notDrawings`. A schedule's
 * viewport is stored with `scale: 1` (the app's `drawing-register-actions.ts`, `continuation-pages.ts`), so it counts as a
 * drawing at 1:1: a plan at 1:100 with a schedule beside it prints "As indicated", and a sheet of schedules only (the drawing
 * register's) prints "1:1". The app passes the schedules' ids (`useSheetParams.ts`) and prints "1:100" and a dash.
 */

import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { describe, expect, it } from 'vitest';
import type { ProjectDocument, ProjectSheet } from './document.js';
import { sheetGraphic } from './sheet-graphic.js';
import type { SheetSchedules } from './sheet-schedules.js';
import type { TitleBlockTemplate } from './title-block-template.js';

const drawing = {
  config: { plane: { axis: 'y', position: 1.2, flipped: false }, projectionDepth: 0, includeHiddenLines: false, creaseAngle: 30, scale: 100 },
  lines: [{ line: { start: { x: 0, y: 0 }, end: { x: 10, y: 4 } }, category: 'projection', visibility: 'visible', entityId: 1, ifcType: 'IfcWall', modelIndex: 0, depth: 0 }],
  cutPolygons: [],
  projectionPolygons: [],
  bounds: { min: { x: 0, y: 0 }, max: { x: 10, y: 4 } },
  stats: { cutLineCount: 0, projectionLineCount: 1, hiddenLineCount: 0, silhouetteLineCount: 0, polygonCount: 0, totalTriangles: 0, processingTimeMs: 0 },
} as unknown as Drawing2D;

const template: TitleBlockTemplate = { items: [{ id: 's', kind: 'text', x: 2, y: 8, size: 3.5, text: '{Scale}' }] };
const PLAN = { id: 'vp', viewId: 'v1', x: 150, y: 120, scale: 100, width: 0, height: 0, center: null };
/** As the app stores a schedule's viewport: the schedule's id where a view's would be, scale 1. */
const SCHEDULE = { id: 'vs', viewId: 'sch1', x: 320, y: 120, scale: 1, width: 0, height: 0, center: null };
const sheet = (viewports: ProjectSheet['viewports']): ProjectSheet => ({ id: 's1', number: 'A-101', name: 'Plan', createdAt: 0, paper: 'A3', orientation: 'landscape', viewports });
const doc = (s: ProjectSheet): ProjectDocument => ({
  name: 'House', models: [], sheets: [s], titleBlockTemplate: template,
  views: [{ id: 'v1', kind: 'plan', name: 'Ground', createdAt: 0, cutHeight: 1.2, level: { name: 'Ground', elevation: 0, storeyGlobalIds: [] } }],
}) as ProjectDocument;
/** One schedule, laid out by a pager as the rooms schedule or the register is (`SheetSchedules.pages`). */
const schedules: SheetSchedules = { tables: new Map(), pages: new Map([['sch1', () => ({ width: 60, height: 20, prims: [] })]]), locale: 'en' };

const scaleOf = (s: ProjectSheet, placed: SheetSchedules = schedules): string | undefined =>
  sheetGraphic(s, doc(s), new Map([['v1', drawing]]), undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, { schedules: placed })
    .texts.find((t) => t.field === 'Scale')?.text;

describe('the scale the engine\'s title block states on a sheet that holds a schedule', () => {
  it('is the drawing\'s scale: a schedule beside a 1:100 plan does not make it "As indicated"', () => {
    expect(scaleOf(sheet([PLAN, SCHEDULE]))).toBe('1:100');
  });

  it('is a dash on a sheet of schedules only, never 1:1', () => {
    expect(scaleOf(sheet([SCHEDULE]))).toBe('—');
  });

  it('counts a schedule the sheets leave out (no pager, no table) as no drawing, by its id', () => {
    expect(scaleOf(sheet([PLAN, SCHEDULE]), { tables: new Map(), ids: new Set(['sch1']), locale: 'en' })).toBe('1:100');
  });
});
