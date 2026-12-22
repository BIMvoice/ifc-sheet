/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * AC20-FZK-Haus's views on a sheet, their paths written from bytes (`paper-path.ts`): byte for byte the text the sheet wrote
 * before, for every plan, section and elevation of the default set at 1:100. Each line pen a view's `viewportPens` gives holds the
 * text its group's lines gave as `toFixed(2)` and joined strings (the groups are the engine's `penGroups`, which this change leaves
 * alone), and every ring of every cut face is written as it was. The elevations, all seen lines, are the case the change is for.
 */

import '@/test/setup-dom.js';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { AXIS_NAME, generateDefaultSet, penGroups, resolveViewGraphics, type DefaultSet } from '@bimvoice/ifcsheet';
import { generateViewDrawings, openModel } from '@bimvoice/ifcsheet/headless';
import { drawingToScreen, type SectionAxisName, type ViewTransform } from '@/drafting/frame';
import { DEFAULT_GRAPHIC_STANDARD } from '@/drafting/graphic-standard';
import { FZK_HAUS, loadPlanModel, planModelMissing } from '@/test/discipline-plan-fixture';
import { resetProject } from '@/project/project-store';
import { styledDrawing } from '@/project/view-graphics';
import { fillOrder } from '@/project/view-scheme-style';
import { appViewStyler } from '@/project/view-styler';
import { paperPath } from './paper-path';
import { viewportPens } from './viewport-pens';

type P = { x: number; y: number };

/** The text before this change: each point put on the paper, each of its numbers `toFixed(2)`, the pieces joined. */
const pt = (p: P, t: ViewTransform, axis: SectionAxisName) => { const s = drawingToScreen(p, t, axis); return `${s.x.toFixed(2)} ${s.y.toFixed(2)}`; };
const loop = (pts: readonly P[], t: ViewTransform, axis: SectionAxisName) => `M${pts.map((p) => pt(p, t, axis)).join('L')}Z`;

/** A sheet's transform: 1:100 (10 paper mm a metre), the viewport's centre off the paper's origin. */
const SHEET: ViewTransform = { scale: 10, x: 420.37, y: 297.13 };

/** A line pen by what it draws with: without a CAD layer standard no two of a view's line pens draw alike. */
const penKey = (p: { layer: string; stroke: string | null; width: number; dash?: string }) => `${p.layer}|${p.stroke}|${p.width}|${p.dash ?? ''}`;

describe('the paths of AC20-FZK-Haus\'s views on a sheet, written from bytes', { skip: planModelMissing(FZK_HAUS) }, () => {
  let set: DefaultSet;
  let drawings: Map<string, Drawing2D>;

  before(async () => {
    // The model in the viewer's store, as the app has it (the view's styler reads it), and the wasm read off disk.
    await loadPlanModel(FZK_HAUS);
    const engine = await openModel(new Uint8Array(readFileSync(FZK_HAUS)));
    const made = generateDefaultSet(engine);
    const extent = engine.extent;
    assert.ok(made && extent, 'the engine lays out a set');
    set = made;
    drawings = await generateViewDrawings(set.document.views, engine.buildingMeshes, set.levels, extent);
  });
  after(() => resetProject());

  it('gives every line pen of every view the text its lines gave before', () => {
    let elevationLines = 0;
    for (const view of set.document.views) {
      const raw = drawings.get(view.id);
      if (!raw?.lines.length) continue;
      const graphics = resolveViewGraphics(view, []);
      const drawing = styledDrawing(raw, graphics);
      const axis = AXIS_NAME[drawing.config.plane.axis];
      const styler = appViewStyler(graphics, drawing, DEFAULT_GRAPHIC_STANDARD);
      const pens = viewportPens(drawing, graphics, SHEET, axis, [], undefined, undefined, DEFAULT_GRAPHIC_STANDARD, styler);
      const groups = penGroups(fillOrder(drawing), drawing.lines, styler).filter((g) => g.fill === null);
      const written = new Map(pens.filter((p) => p.fill === null && p.layer !== 'HATCH').map((p) => [penKey(p), p.d]));
      const before = new Map(groups.map((g) => [penKey(g), g.lines.map((l) => `M${pt(l.line.start, SHEET, axis)}L${pt(l.line.end, SHEET, axis)}`).join('')]));
      assert.ok(before.size > 0, `${view.name} has line pens`);
      assert.deepEqual(written, before, view.name);
      if (view.kind === 'elevation') elevationLines += groups.reduce((n, g) => n + g.lines.length, 0);
    }
    assert.ok(elevationLines > 100, `the elevations hold lines to compare (${elevationLines})`);
  });

  it('writes every ring of every cut face as it was written before', () => {
    let rings = 0;
    for (const view of set.document.views) {
      const drawing = drawings.get(view.id);
      if (!drawing) continue;
      const axis = AXIS_NAME[drawing.config.plane.axis];
      const path = paperPath(SHEET, axis);
      for (const { polygon } of drawing.cutPolygons) {
        const faces = [polygon.outer, ...polygon.holes];
        assert.equal(path.rings(faces), faces.map((r) => loop(r, SHEET, axis)).join(''), view.name);
        rings += faces.length;
      }
    }
    assert.ok(rings > 20, `the plans and sections cut faces to compare (${rings})`);
  });
});
