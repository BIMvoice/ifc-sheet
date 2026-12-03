/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The panes of the windows of an elevation or section and its opening lines (#980, #965), as the app and the headless engine draw them on
 * AC20-FZK-Haus. The app (`viewElevationSymbols` over the loaded meshes, `symbolOverlays` for the sheet) and the engine
 * (`viewOpeningSymbols` over `openModel`'s meshes, `paneGeometry`) read one drawing and one set of graphics: the panes, the hatch strokes
 * in them and the symbols left when the opening lines are off must be the same.
 */

import '@/test/setup-dom.js';
import { before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Drawing2D, SectionPlaneConfig } from '@ifc-lite/drawing-2d';
import { elevationSymbolOptions, generateDefaultSet, paneGeometry, panePaintOf, viewOpeningSymbols as engineSymbols, visibleEntities, type OpeningSymbol, type ViewGraphics } from '@bimvoice/ifcsheet';
import { generateViewDrawings, openModel, sectionConfigFor, type OpenedModel } from '@bimvoice/ifcsheet/headless';
import { FZK_HAUS, loadPlanModel, planModelMissing } from '@/test/discipline-plan-fixture';
import { builtInPatterns } from '@/drafting/hatch/library';
import { useViewerStore } from '@/store';
import { resetProject, useProjectStore } from './project-store';
import { viewElevationSymbols } from './view-symbols';
import { symbolOverlays } from './plan-overlays';
import { hiddenClasses } from './view-graphics';
import type { ProjectView } from './types';
import { invalidateJoineryReads } from '@/joinery/element-spec';

interface Row { name: string; kind: 'elevation' | 'section'; plane: SectionPlaneConfig; drawing: Drawing2D }

const HATCHED: ViewGraphics = { categories: { windows: { paneFill: '#a8d0e6', paneHatch: 'LINES45' } } };
const OFF: ViewGraphics = { elevationOpeningLines: false };

/** Every shape of a symbol, to a micrometre, in a fixed order. */
const round = (v: unknown) => JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === 'number' ? Math.round(x * 1e6) / 1e6 : x)));
const sorted = (list: readonly OpeningSymbol[]) => [...list].sort((a, b) => a.id - b.id).map((s) => round({ id: s.id, kind: s.kind, shapes: s.shapes, heavy: s.heavy ?? [], dashed: s.dashed ?? [], panes: s.panes ?? [] }));

describe('the engine paints the panes and drops the opening lines of the elevations of AC20-FZK-Haus as the app does', { skip: planModelMissing(FZK_HAUS) }, () => {
  let engine: OpenedModel;
  let rows: Row[];

  before(async () => {
    await loadPlanModel(FZK_HAUS);
    engine = await openModel(new Uint8Array(readFileSync(FZK_HAUS)));
    const set = generateDefaultSet(engine);
    assert.ok(set && engine.extent, 'the engine lays out a set');
    const section = (name: string, axis: 'front' | 'side', offset: number): ProjectView => ({ id: name, kind: 'section', name, plane: { axis, offset, flipped: false }, createdAt: 0 }) as ProjectView;
    const views = [...set.document.views.filter((v) => v.kind === 'elevation'), section('Section through the south wall', 'front', -0.16), section('Section through the west wall', 'side', 0.16)];
    const drawings = await generateViewDrawings(views, engine.buildingMeshes, set.levels, engine.extent);
    rows = views.map((v) => ({ name: v.name, kind: v.kind as 'elevation' | 'section', plane: sectionConfigFor(v, set.levels, engine.extent!)!.plane, drawing: drawings.get(v.id)! }));
  });
  beforeEach(() => { resetProject(); invalidateJoineryReads(); });

  const appMeshes = () => [...useViewerStore.getState().models.values()].flatMap((m) => m.geometryResult?.meshes ?? []);
  const app = (r: Row, graphics?: ViewGraphics) => viewElevationSymbols(appMeshes(), r.plane, visibleEntities(r.drawing), hiddenClasses(graphics), useProjectStore.getState().symbolFlips, 'fine', elevationSymbolOptions(graphics));
  const eng = (r: Row, graphics?: ViewGraphics) => {
    const { joineryTypes, joineryMapping, symbolFlips, openingLines } = useProjectStore.getState();
    return engineSymbols(engine.buildingMeshes, r.plane, r.drawing, { live: { dataStore: engine.dataStore, view: null }, project: { joineryTypes: joineryTypes ?? [], joineryMapping: joineryMapping!, symbolFlips, openingLines } }, graphics);
  };

  it('finds the same panes in every row, and gives every window of the rows one', () => {
    let windows = 0;
    for (const r of rows) {
      const a = app(r, HATCHED), e = eng(r, HATCHED);
      assert.deepEqual(sorted(e), sorted(a), `${r.name}: symbols and panes, engine vs app`);
      for (const w of e.filter((s) => s.kind === 'window')) { windows++; assert.ok((w.panes?.length ?? 0) > 0, `${r.name}: window ${w.id} has a pane`); }
    }
    assert.ok(windows >= 8, `the rows see windows (${windows})`);
  });

  it('draws no pane when the view says nothing, and the symbols are what they were', () => {
    for (const r of rows) {
      const a = app(r), e = eng(r);
      assert.deepEqual(sorted(e), sorted(a), r.name);
      assert.ok(e.every((s) => s.panes === undefined), `${r.name}: no panes`);
    }
  });

  it('the hatch and the fill on the sheet are the engine\'s geometry, one overlay each, tagged as windows', () => {
    const patterns = builtInPatterns();
    for (const r of rows.filter((x) => x.kind === 'elevation')) {
      const geometry = paneGeometry(eng(r, HATCHED), panePaintOf(HATCHED), patterns);
      assert.ok(geometry && geometry.segments.length > 0, `${r.name}: panes to paint`);
      const overlays = symbolOverlays(appMeshes(), r.plane, undefined, new Set(), r.drawing, undefined, 'fine', undefined, true, HATCHED, patterns).filter((o) => o.ifcType === 'IfcWindow');
      const fill = overlays.find((o) => o.layer === 'COLOUR'), hatch = overlays.find((o) => o.layer === 'HATCH');
      assert.equal(fill?.fill, '#a8d0e6');
      assert.equal(fill?.shapes.length, geometry.loops.length, `${r.name}: the panes filled`);
      assert.equal(hatch?.shapes.length, geometry.segments.length, `${r.name}: the strokes of the hatch`);
    }
    // Blank by default: no overlay of a pane.
    const none = symbolOverlays(appMeshes(), rows[0].plane, undefined, new Set(), rows[0].drawing, undefined, 'fine', undefined, true, undefined, patterns);
    assert.equal(none.filter((o) => o.ifcType === 'IfcWindow' && (o.layer === 'COLOUR' || o.layer === 'HATCH')).length, 0);
  });

  it('with the opening lines off both sides keep every window and frame and drop the door\'s opening lines', () => {
    for (const r of rows) {
      const a = app(r, OFF), e = eng(r, OFF);
      assert.deepEqual(sorted(e), sorted(a), `${r.name}: engine vs app`);
      assert.equal(e.filter((s) => s.kind === 'door').length, 0, `${r.name}: a door with no type has opening lines only`);
      const on = eng(r);
      assert.equal(e.filter((s) => s.kind === 'window').length, on.filter((s) => s.kind === 'window').length, `${r.name}: the windows stay`);
    }
  });
});
