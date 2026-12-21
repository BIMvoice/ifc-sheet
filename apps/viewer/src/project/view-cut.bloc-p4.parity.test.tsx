/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The engine's sheets (the CLI, the MCP) and the app cut a view from the same meshes and get the same drawing, on
 * bloc-p4: the elevations of sheet A-201, the sections of sheet A-301 and the first plan of the starting set.
 *
 * What is compared is what `Drawing2DGenerator.generate` is handed and what it returns, on each side's own path:
 *
 * - the engine: `generateViewDrawings` with the arguments `sheetGraphics` gives it (the building's meshes in the order
 *   the geometry batches made them, the terrain after them, the building's extent, the storey floors, the data store).
 *   Its one call of the generator is read off the generator itself: its meshes, its plane, its options, its drawing.
 * - the app: the view opened as `ViewDrawingHost` opens it (`viewDrawing`: the real `useDrawingGeneration` hook, the
 *   data store, the levels), and the job the hook sends the generation worker (`viewCutJobs`: its meshes in the
 *   model's order, its plane, its options, its profiles), run by the worker's own `runGenerateJob`.
 *
 * That point, and not the drawing each side shows, because the two differ after it on purpose: the app styles its
 * drawing (an elevation's outline becomes `silhouette`, `drawingAsViewShows`), the engine does not yet, and what both
 * do after the cut (the ground, the overhead roof, the turn) is one function each in `@bimvoice/ifcsheet`, compared by
 * the parity tests beside this one. Before it nothing is shared but the rules, so that is where the two can drift.
 *
 * Three rows a group, each a whole comparison:
 * 1. the same meshes: element for element, vertex for vertex, whatever order each side hands them in;
 * 2. the same plane, bands and options, and no profiles on either side. The numbers agree to a micrometre and not to
 *    the last bit: the app keeps a plane as a percentage of its bounds and turns it back into metres. The config's own
 *    `includeHiddenLines` is left out, it is an echo nothing reads (the generator takes the switch from its options,
 *    which are compared);
 * 3. the same drawing: the engine's, as its own call returned it, against the app's job run on the engine's plane, so
 *    the two drawings come from one config and differ only if the meshes, their order, the options or the profiles do.
 *    Compared whole (`assertSameDrawing`), every line and face in its place.
 */

import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Drawing2DGenerator, type Drawing2D, type SectionConfig } from '@ifc-lite/drawing-2d';
import type { MeshData } from '@ifc-lite/geometry';
import { generateDefaultSet, storeyFloorsOf, terrainMeshesOf } from '@bimvoice/ifcsheet';
import { generateViewDrawings, openModel, type OpenedModel } from '@bimvoice/ifcsheet/headless';
import { runGenerateJob, type GenerateJob } from '@/lib/drawing/generation/generate-job';
import { inModelOrder } from '@/lib/drawing/generation/model-order';
import { assertSameDrawing } from '@/test/same-drawing';
import { viewCutJobs, wasmOutline } from '@/test/view-cut-jobs';
import { meshFile, viewDrawing } from '@/test/view-drawing-harness';
import type { ProjectLevel, ProjectView } from './types';

const BLOC = new URL('../../public/samples/bloc-p4.ifc', import.meta.url);
const SKIP = 'the wasm runtime is not built: run `pnpm build:wasm:fetch` first';
const LONG = { timeout: 30 * 60 * 1000 };
/** How far apart two lengths of a plane or a band may be, metres. */
const MICROMETRE = 1e-6;

type CutView = Extract<ProjectView, { kind: 'plan' | 'elevation' | 'section' }>;
type GenerateArgs = Parameters<Drawing2DGenerator['generate']>;

/** What the engine handed the generator for a view, and what it got back. */
interface EngineCut {
  meshes: MeshData[];
  config: SectionConfig;
  options: NonNullable<GenerateArgs[2]>;
  profiles: GenerateArgs[3];
  drawing: Drawing2D;
}

interface Row { view: CutView; job: GenerateJob; engine: EngineCut }

const isCut = (view: ProjectView | undefined): view is CutView => view?.kind === 'plan' || view?.kind === 'elevation' || view?.kind === 'section';

/** A drawing without the time it took, as plain data (the engine's was copied when it was read, so the app's is too). */
const settled = (d: Drawing2D): Drawing2D => structuredClone({ ...d, stats: { ...d.stats, processingTimeMs: 0 } });

/**
 * The engine's cut of `view`, with the arguments `sheetGraphics` calls `generateViewDrawings` with. The generator is
 * the one both sides run, so its call is read there; it is put back whatever happens.
 */
async function engineCut(view: CutView, model: OpenedModel, levels: readonly ProjectLevel[]): Promise<EngineCut> {
  const calls: EngineCut[] = [];
  const errors: unknown[] = [];
  const original = Drawing2DGenerator.prototype.generate;
  Drawing2DGenerator.prototype.generate = async function (this: Drawing2DGenerator, ...args: GenerateArgs): Promise<Drawing2D> {
    const drawing = await original.apply(this, args);
    const [meshes, config, options, profiles] = args;
    calls.push({ meshes: [...meshes], config: structuredClone(config), options: { ...options }, profiles, drawing: settled(drawing) });
    return drawing;
  };
  try {
    assert.ok(model.extent, 'the model has an extent');
    const drawings = await generateViewDrawings(
      [view], model.buildingMeshes, levels, model.extent, (_view, error) => { errors.push(error); }, undefined,
      storeyFloorsOf(model.buildingMeshes, model.dataStore.spatialHierarchy), terrainMeshesOf(model.meshes, model.dataStore), model.dataStore,
    );
    assert.deepEqual(errors, [], `${view.name}: the engine draws the view`);
    assert.ok(drawings.get(view.id), `${view.name}: the engine draws the view`);
  } finally {
    Drawing2DGenerator.prototype.generate = original;
  }
  assert.equal(calls.length, 1, `${view.name}: the engine cuts the view once, with the generator this test reads`);
  return calls[0]!;
}

const sameNumbers = (a: ArrayLike<number>, b: ArrayLike<number>): boolean => {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};

/** How the meshes the app cuts differ from the engine's, in a sentence; null when they are the same, element for element and vertex for vertex. */
function meshDifference(app: readonly MeshData[], engine: readonly MeshData[]): string | null {
  const named = (m: MeshData) => `${m.expressId} (${m.ifcType ?? 'no class'})`;
  const elements = (list: readonly MeshData[]) => new Map(list.map((m) => [`${m.modelIndex ?? 0}:${m.expressId}`, m]));
  const [inApp, inEngine] = [elements(app), elements(engine)];
  const onlyApp = [...inApp].filter(([key]) => !inEngine.has(key)).map(([, m]) => named(m));
  const onlyEngine = [...inEngine].filter(([key]) => !inApp.has(key)).map(([, m]) => named(m));
  const some = (list: string[]) => `${list.length}: ${list.slice(0, 12).join(', ')}${list.length > 12 ? '...' : ''}`;
  if (onlyApp.length > 0 || onlyEngine.length > 0) return `elements only the app cuts, ${some(onlyApp)}; only the engine, ${some(onlyEngine)}`;
  if (app.length !== engine.length) return `${app.length} meshes against ${engine.length}, of the same ${inApp.size} elements`;
  // By element, an element's own meshes in the order its one geometry job made them: the order both sides are compared in.
  const [a, e] = [inModelOrder(app), inModelOrder(engine)];
  for (let i = 0; i < a.length; i++) {
    if (a[i].expressId !== e[i].expressId) return `mesh ${i}: element ${named(a[i])} against ${named(e[i])}`;
    if (!sameNumbers(a[i].positions, e[i].positions) || !sameNumbers(a[i].indices, e[i].indices)) return `mesh ${i}, of element ${named(a[i])}: other vertices or triangles`;
  }
  return null;
}

/** How the app's config differs from the engine's, in a sentence; null when every field is the same, a number to a micrometre. */
function configDifference(app: unknown, engine: unknown, path = 'config'): string | null {
  if (typeof app === 'number' && typeof engine === 'number') {
    return app === engine || Math.abs(app - engine) <= MICROMETRE ? null : `${path}: ${app} against ${engine}`;
  }
  if (app !== null && engine !== null && typeof app === 'object' && typeof engine === 'object') {
    const [a, e] = [app as Record<string, unknown>, engine as Record<string, unknown>];
    for (const key of new Set([...Object.keys(a), ...Object.keys(e)])) {
      // An echo nothing reads: the generator takes the switch from its options.
      if (path === 'config' && key === 'includeHiddenLines') continue;
      const difference = configDifference(a[key], e[key], `${path}.${key}`);
      if (difference) return difference;
    }
    return null;
  }
  return app === engine ? null : `${path}: ${JSON.stringify(app)} against ${JSON.stringify(engine)}`;
}

describe('bloc-p4: the engine cuts a view from what the app cuts it from, and draws the same', () => {
  let groups: Record<string, Row[]> | null = null;

  before(async () => {
    // One meshing at a time: the wasm runtime is single-threaded.
    const geometry = await meshFile(BLOC);
    if (!geometry) return;
    const model = await openModel(new Uint8Array(readFileSync(BLOC)));
    const set = generateDefaultSet(model);
    assert.ok(set, 'a default set');
    const views = set.document.views;
    const hung = (number: string): CutView[] => {
      const sheet = set.document.sheets.find((s) => s.number === number);
      assert.ok(sheet, `the set has sheet ${number}`);
      const ids = [...new Set((sheet.viewports ?? []).map((vp) => vp.viewId))];
      return ids.map((id) => views.find((v) => v.id === id)).filter(isCut);
    };
    const picked: Record<string, CutView[]> = {
      'the elevations of sheet A-201': hung('A-201'),
      'the sections of sheet A-301': hung('A-301'),
      'the first plan': views.filter((v): v is CutView => v.kind === 'plan').slice(0, 1),
    };
    for (const [name, list] of Object.entries(picked)) assert.ok(list.length > 0, `${name}: the set has them`);
    assert.ok(picked['the elevations of sheet A-201'].every((v) => v.kind === 'elevation'), 'sheet A-201 hangs elevations');
    assert.ok(picked['the sections of sheet A-301'].every((v) => v.kind === 'section'), 'sheet A-301 hangs sections');

    const all = Object.values(picked).flat();
    // The app's side: each view opened as its host opens it, with the model's data and the set's levels.
    const jobs = await viewCutJobs(all, geometry, (view) => viewDrawing(view, geometry, model.dataStore.spatialHierarchy, undefined, {}, model.dataStore, set.levels));
    const rows: Record<string, Row[]> = {};
    for (const [name, list] of Object.entries(picked)) {
      rows[name] = [];
      for (const view of list) {
        const job = jobs.get(view.id);
        assert.ok(job, `${view.name}: the app cuts the view`);
        rows[name].push({ view, job, engine: await engineCut(view, model, set.levels) });
      }
    }
    groups = rows;
  }, LONG);

  for (const name of ['the elevations of sheet A-201', 'the sections of sheet A-301', 'the first plan']) {
    it(`${name}: both cut the same meshes`, (t) => {
      if (!groups) return t.skip(SKIP);
      for (const { view, job, engine } of groups[name]) {
        assert.ok(engine.meshes.length > 0, `${view.name}: the engine cuts some meshes`);
        const difference = meshDifference(job.meshes, engine.meshes);
        if (difference !== null) assert.fail(`${view.name}: the app and the engine cut other meshes. ${difference}`);
      }
    });

    it(`${name}: both cut on the same plane, with the same bands and options, and no profiles`, (t) => {
      if (!groups) return t.skip(SKIP);
      for (const { view, job, engine } of groups[name]) {
        const difference = configDifference(job.config, engine.config);
        if (difference !== null) assert.fail(`${view.name}: the app's plane and bands against the engine's. ${difference}`);
        const { includeHiddenLines, includeProjection, includeEdges, mergeLines, outlineProvider } = engine.options;
        assert.deepEqual({ includeHiddenLines, includeProjection, includeEdges, mergeLines, outline: outlineProvider !== undefined }, { ...job.options }, `${view.name}: the options`);
        assert.equal(job.profiles?.length ?? 0, 0, `${view.name}: the app hands the generator no profiles`);
        assert.equal(engine.profiles?.length ?? 0, 0, `${view.name}: the engine hands the generator no profiles`);
      }
    });

    it(`${name}: the engine's drawing is the app's`, LONG, async (t) => {
      if (!groups) return t.skip(SKIP);
      for (const { view, job, engine } of groups[name]) {
        // The app's job as the worker runs it, on the engine's plane: one config, so only what each side cuts from can differ.
        const app = settled(await runGenerateJob({ ...job, config: engine.config }, wasmOutline));
        assert.ok(engine.drawing.lines.length > 0, `${view.name}: the engine draws lines`);
        assertSameDrawing(engine.drawing, app, `${view.name}: the engine's drawing, against the app's`);
      }
    });
  }
});
