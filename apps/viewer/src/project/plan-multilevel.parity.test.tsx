/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #623, the app against the engine on plans of a model with two or more storeys, and on a reflected plan: the app's real
 * path (`viewDrawing`: the `useDrawingGeneration` hook, with the parsed spatial hierarchy) and the engine's sheets
 * (`generateViewDrawings`, floors from `storeyFloorsOf`) draw the same meshes, and the two drawings hold the same
 * lines per category and the same faces. Both take their bands from `planProjectionBands`; a side that stops calling it
 * draws no projection, and every row asks for some.
 *
 * Fixtures: AC20-FZK-Haus (two storeys), bloc-p4 (five), `plan-cut-above-top.ifc` (one level: walls 0 to 3.0 m, a slab
 * 3.0 to 3.3 m).
 */

import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import type { GeometryResult } from '@ifc-lite/geometry';
import { Drawing2DGenerator, type SectionConfig } from '@ifc-lite/drawing-2d';
import { generateDefaultSet, planProjectionBands, storeyFloorsOf, viewProjection } from '@bimvoice/ifcsheet';
import { generateViewDrawings, openModel, type OpenedModel } from '@bimvoice/ifcsheet/headless';
import { TYPE_VISIBILITY_SEMANTIC_DEFAULTS } from '@/store/constants';
import { boundsOf, meshFile, viewDrawing } from '@/test/view-drawing-harness';
import type { PlanProjectView, ProjectLevel } from './types';

const FZK = new URL('../test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url);
const BLOC = new URL('../../public/samples/bloc-p4.ifc', import.meta.url);
const ONE_LEVEL = new URL('./__fixtures__/plan-cut-above-top.ifc', import.meta.url);

/** Every line, hidden ones too: both sides classify them (the app and the sheet both draw them dashed; a plan only drops them when it says `showHidden: false`). */
const counts = (d: Drawing2D) => {
  const lines = d.lines;
  return {
    lines: lines.length,
    cut: lines.filter((l) => l.category === 'cut').length,
    projection: lines.filter((l) => l.category === 'projection').length,
    seenProjection: lines.filter((l) => l.category === 'projection' && l.visibility !== 'hidden').length,
    hidden: lines.filter((l) => l.visibility === 'hidden').length,
    cutPolygons: d.cutPolygons.length,
    projectionPolygons: d.projectionPolygons.length,
  };
};

const GROUND: ProjectLevel = { name: 'Ground', elevation: 0, storeyGlobalIds: [] };

interface Loaded { geometry: GeometryResult; model: OpenedModel; levels: readonly ProjectLevel[]; plans: PlanProjectView[] }

async function load(file: URL): Promise<Loaded | null> {
  const geometry = await meshFile(file);
  if (!geometry) return null;
  const model = await openModel(new Uint8Array(readFileSync(file)));
  const set = generateDefaultSet(model);
  assert.ok(set, 'a default set');
  return { geometry, model, levels: set.levels, plans: set.document.views.filter((v): v is PlanProjectView => v.kind === 'plan') };
}

/** Both sides draw `view`; the rows say how much projection it has to have. */
async function drawings(l: Loaded, view: PlanProjectView) {
  const hierarchy = l.model.dataStore.spatialHierarchy;
  const app = await viewDrawing(view, l.geometry, hierarchy, { ...TYPE_VISIBILITY_SEMANTIC_DEFAULTS, site: false });
  assert.ok(app, 'the app drew nothing');
  // The engine's own inputs (`sheetGraphics`): the building's meshes, which leave out the spaces, openings and type
  // library the app's class filter drops, and the extent measured on them.
  const floors = storeyFloorsOf(l.model.buildingMeshes, hierarchy);
  const engine = (await generateViewDrawings([view], l.model.buildingMeshes, l.levels, l.model.extent!, undefined, undefined, floors)).get(view.id);
  assert.ok(engine, 'the engine drew nothing');
  return { app, engine };
}

async function both(l: Loaded, view: PlanProjectView) {
  const { app, engine } = await drawings(l, view);
  return { app: counts(app), engine: counts(engine) };
}

describe('plans of a model with two or more storeys, and reflected plans, app against engine (#623)', () => {
  let fzk: Loaded | null = null;
  let bloc: Loaded | null = null;
  let one: Loaded | null = null;
  // One at a time: the wasm runtime is single-threaded and panics on a second meshing in flight.
  before(async () => { fzk = await load(FZK); bloc = await load(BLOC); one = await load(ONE_LEVEL); });

  /** `minProjection`: the projection lines the plan has to draw, so that a side that stops projecting fails whatever the other does. */
  async function row(t: { skip: (m: string) => void }, pick: () => [Loaded | null, PlanProjectView | undefined], minProjection: number) {
    const [l, view] = pick();
    if (!l) { t.skip('wasm bundle not built: run `pnpm build:wasm:fetch` first'); return; }
    assert.ok(view, 'the plan exists');
    const { app, engine } = await both(l, view);
    assert.ok(app.lines > 0, 'an empty drawing proves nothing');
    assert.ok(app.seenProjection >= minProjection, `the app draws at least ${minProjection} projection lines it shows (drew ${app.seenProjection})`);
    assert.deepEqual(engine, app);
  }
  const named = (l: Loaded | null, name: RegExp) => l?.plans.find((p) => name.test(p.name));

  // The default 1.2 m cut: the ground slab's top sits exactly 1.2 m under it, and the app's cut position is 1.2000000000000002 (#628).
  // 569 since an edge is visible where its own element shows at its depth in a pixel beside it (#768): 16 seen pieces more
  // than the 553 of the point sample. The slab top occludes on both sides (the band's edge allowance). 568 since an outline
  // line takes its own element's depth and a face seen edge-on no longer fills raster pixels (#557): one door piece fewer.
  const ground = (extra: Partial<PlanProjectView> = {}) => named(fzk, /Erdgeschoss/) && { ...named(fzk, /Erdgeschoss/)!, id: `fzk-eg-${JSON.stringify(extra)}`, ...extra };
  // 554 since an edge's hidden end is bisected rather than halfway between two samples (#812): three seen projection pieces fewer, the edge
  // ends having moved. 557 since a line behind the plane is left out where it lies inside a cut face or on the seam between two (#749): a line that
  // crosses a cut wall below the cut is split at the wall, and its piece under the wall is gone.
  // 552 since a triangle thinner than 0.01 mm in the view is left out of an element's outline as edge-on (#863): the door jambs of
  // wall 18698 at x 2.4925 and 6.1025 had a vertex 10 µm off their face (2.49249), and each jamb's seen line from -5.85 to -5.99
  // drew as two pieces (0.02 m and 0.12 m) with that jog between them; it is one 0.14 m line now, as at the clean jamb x 5.2175.
  // The same edge-on jamb faces gave the dashed lines across the wall at x 1.6075, 2.4925, 6.1025 (wall 18698) and y -5.4425,
  // -4.5575 (wall 17040), which the clean jamb never had; they are gone on both sides too. Both sides still draw the same lines.
  it('FZK Erdgeschoss, the default 1.2 m cut: 552 projection lines on both sides (#628, #768, #557, #749, #812, #863)', async (t) => {
    await row(t, () => [fzk, ground()], 552);
    if (fzk) assert.equal((await both(fzk, ground()!)).app.seenProjection, 552);
  });
  it('FZK Dachgeschoss', (t) => row(t, () => [fzk, named(fzk, /Dachgeschoss/)], 100));
  it('FZK Dachgeschoss, depth 4: the stair of the floor below, through the opening (#979)', async (t) => {
    if (!fzk) { t.skip('wasm bundle not built: run `pnpm build:wasm:fetch` first'); return; }
    const view = named(fzk, /Dachgeschoss/) && { ...named(fzk, /Dachgeschoss/)!, id: 'fzk-dg-depth4', viewDepth: 4 };
    assert.ok(view, 'the plan exists');
    const drawing = await viewDrawing(view, fzk.geometry, fzk.model.dataStore.spatialHierarchy, { ...TYPE_VISIBILITY_SEMANTIC_DEFAULTS, site: false });
    assert.ok(drawing, 'the app drew nothing');
    const lower = drawing.lines.filter((l) => l.category === 'projection' && l.ifcType === 'IfcStair' && l.visibility !== 'hidden' && l.depth > view.cutHeight + 0.1);
    assert.ok(lower.length >= 20, `the lower stair is drawn through the opening (drew ${lower.length})`);
  });
  it('FZK Dachgeschoss, depth 4 without the floor below: its dashed lines go, the stair through the opening stays', async (t) => {
    if (!fzk) { t.skip('wasm bundle not built: run `pnpm build:wasm:fetch` first'); return; }
    const base = named(fzk, /Dachgeschoss/);
    assert.ok(base, 'the plan exists');
    // The default draws the floor below: the row has something to remove before it says the switch removes it.
    const drawn = await drawings(fzk, { ...base, id: 'fzk-dg-depth4-lower-on', viewDepth: 4 });
    const view = { ...base, id: 'fzk-dg-depth4-lower-off', viewDepth: 4, showLowerFloor: false };
    const { app, engine } = await drawings(fzk, view);
    const dashed = (d: Drawing2D) => d.lines.filter((l) => l.visibility === 'hidden' || l.category === 'hidden');
    const belowFloor = (d: Drawing2D) => dashed(d).filter((l) => Math.min(l.depth, l.depthEnd ?? l.depth) > view.cutHeight + 1e-6);
    assert.ok(belowFloor(drawn.app).length > 0, 'the default draws the floor below, dashed');
    assert.equal(belowFloor(app).length, 0, 'the app leaves the floor below out');
    assert.equal(belowFloor(engine).length, 0, 'the engine leaves the floor below out');
    assert.deepEqual(counts(engine), counts(app));
    const stair = (d: Drawing2D) => d.lines.filter((l) => l.category === 'projection' && l.ifcType === 'IfcStair' && l.visibility !== 'hidden' && l.depth > view.cutHeight + 0.1);
    assert.ok(stair(app).length >= 20, `the stair through the opening stays (drew ${stair(app).length})`);
    assert.ok(dashed(app).some((l) => l.depth <= view.cutHeight + 1e-6), 'the overhead band stays, dashed');
  });
  it('FZK Erdgeschoss, depth 0 (the cut only)', (t) => row(t, () => [fzk, ground({ viewDepth: 0 })], 0));
  it('FZK Erdgeschoss, depth 1', (t) => row(t, () => [fzk, ground({ viewDepth: 1 })], 20));
  it('FZK Erdgeschoss, reflected', (t) => row(t, () => [fzk, ground({ reflected: true })], 1));
  it('FZK Dachgeschoss, reflected, depth 1', (t) => row(t, () => [fzk, named(fzk, /Dachgeschoss/) && { ...named(fzk, /Dachgeschoss/)!, id: 'fzk-refl-d1', reflected: true, viewDepth: 1 }], 1));
  it('bloc-p4, the first plan', (t) => row(t, () => [bloc, bloc?.plans[0]], 100));
  it('bloc-p4, a middle plan', (t) => row(t, () => [bloc, bloc?.plans[2]], 100));

  const flat = (cutHeight: number, extra: Partial<PlanProjectView> = {}): [Loaded | null, PlanProjectView | undefined] =>
    [one && { ...one, levels: [GROUND] }, { id: `one-${cutHeight}-${JSON.stringify(extra)}`, name: 'plan', createdAt: 0, kind: 'plan', level: GROUND, cutHeight, ...extra }];
  it('a one-level plan', (t) => row(t, () => flat(1.2), 10));
  it('a one-level reflected plan', (t) => row(t, () => flat(1.2, { reflected: true }), 10));
  it('a one-level reflected plan, depth 1', (t) => row(t, () => flat(1.2, { reflected: true, viewDepth: 1 }), 10));

  // The engine never flips a plan, so the app's `flipped` has no engine twin: read the bands the app hands the generator
  // and compare them with `planProjectionBands` for a flipped plan.
  it('FZK Erdgeschoss, flipped: the app hands the generator the flipped bands', async (t) => {
    if (!fzk) { t.skip('wasm bundle not built: run `pnpm build:wasm:fetch` first'); return; }
    const view = ground({ viewDepth: 1 });
    assert.ok(view, 'the plan exists');
    const configs: SectionConfig[] = [];
    const original = Drawing2DGenerator.prototype.generate;
    Drawing2DGenerator.prototype.generate = function (this: Drawing2DGenerator, meshes, config, options) { configs.push(config); return original.call(this, meshes, config, options); };
    try {
      await viewDrawing(view, fzk.geometry, fzk.model.dataStore.spatialHierarchy, { ...TYPE_VISIBILITY_SEMANTIC_DEFAULTS, site: false }, { flipped: true });
    } finally { Drawing2DGenerator.prototype.generate = original; }
    assert.equal(configs.length, 1, 'one cut');
    const sent = configs[0]!;
    const { min, max } = boundsOf(fzk.geometry)!;
    const { constructionProjectionDepth, showConstructionProjection } = viewProjection(view);
    const floors = storeyFloorsOf(fzk.model.buildingMeshes, fzk.model.dataStore.spatialHierarchy);
    const bandsFor = (flipped: boolean) => planProjectionBands({ depth: constructionProjectionDepth, projectionOn: showConstructionProjection, floors, position: sent.plane.position, axisMin: min.y, axisMax: max.y, down: true, custom: false, flipped, reflected: false });
    const want = bandsFor(true);
    assert.notDeepEqual(want, bandsFor(false), 'a flipped plan has other bands than an unflipped one, or this row proves nothing');
    assert.equal(sent.plane.flipped, true);
    assert.deepEqual({ below: sent.projectionBelowDepth, above: sent.projectionAboveDepth, clip: sent.clipProjectionBands, depth: sent.projectionDepth },
      { below: want.projectionBelowDepth, above: want.projectionAboveDepth, clip: want.clipProjectionBands, depth: want.projectionDepth });
  });
});
