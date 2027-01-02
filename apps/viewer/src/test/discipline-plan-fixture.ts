/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A real IFC through the real pipeline up to a styled plan, for the discipline
 * plan tests: the parser, the wasm geometry engine, the section generator and
 * `styledDrawing` with the view's own omit predicate (`viewOmits`), the pieces
 * a drawing tab and a sheet put together. The plane and the projection bands
 * are the ones `ViewDrawingHost` / `useDrawingGeneration` derive for a plan
 * with a manual view depth (`sectionPlaneForView`, `viewDisplayOverrides`).
 */

import { existsSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createSectionConfig, Drawing2DGenerator, type Drawing2D } from '@ifc-lite/drawing-2d';
import { GeometryProcessor } from '@ifc-lite/geometry';
import { IfcParser } from '@ifc-lite/parser';
import { MutablePropertyView } from '@ifc-lite/mutations';
import { PropertyValueType } from '@ifc-lite/data';
import { useViewerStore } from '@/store';
import { modelLevels } from '@/project/model-levels';
import { useProjectStore } from '@/project/project-store';
import { levelsFromStoreys, planDepthBelowCut } from '@/project/view-defaults';
import { sectionPlaneForView } from '@/project/view-plane';
import { viewDisplayOverrides } from '@/project/view-drawings';
import { styledDrawing } from '@/project/view-graphics';
import { renderIdGlobalId } from '@/project/element-guid';
import { withoutHiddenElements } from '@/project/view-element-filter';
import { partHostType } from '@/project/part-host';
import { disciplineLeftOut, viewOmits } from '@/project/discipline-facts';
import { containerHiddenIds } from '@/project/view-containers';
import { drawnBySymbol } from '@/project/view-symbols';
import type { ProjectLevel, ProjectView } from '@/project/types';

export interface LoadedPlanModel {
  levels: ProjectLevel[];
  /** The model's elements by Name, express id (= renderer id here). */
  idsByName: Map<string, number>;
  nameOf: (id: number) => string;
  /** `IfcWall`… of a model element. */
  classOf: (id: number) => string;
  /**
   * `containers`: a view limited to spatial containers leaves the rest out of the generator's input, as `ViewDrawingHost` does (the default, `before`), or `ignore` draws the whole model.
   * The view as it draws: with its own omit predicate (`viewOmits`, the default), with the one a view had before
   * discipline plans existed (`main`: a plan leaves out what a symbol draws), or with none. `references`: the drawing the drafting
   * tools snap to and find elements in (the drafting view hands them the generated drawing, not the styled one, whose like cut
   * faces are joined, #349).
   */
  /** `cut`: a drawing already cut (the engine's `generateViewDrawings`, as `ifcsheet build` cuts it), shown and styled here in place of one cut by this fixture. */
  planOf: (view: ProjectView, options?: { omits?: 'view' | 'main' | 'none'; references?: boolean; containers?: 'before' | 'ignore'; cut?: Drawing2D }) => Promise<Drawing2D>;
  /** Names of the model elements that have a cut face or a line in `drawing`. */
  drawnNames: (drawing: Drawing2D) => Set<string>;
  /** Classes of the model elements that have a cut face or a line in `drawing`. */
  drawnClasses: (drawing: Drawing2D) => Set<string>;
  /** Element ids that have a cut face or a line in `drawing`. */
  drawnIds: (drawing: Drawing2D) => Set<number>;
}

/**
 * Let the wasm engine load under happy-dom: `@ifc-lite/geometry` reads the
 * `.wasm` off disk only without a `window`, and happy-dom's `fetch` refuses
 * `file:` (same shim as `useDrawingGeneration.projection.test.tsx`).
 */
export function serveWasmFromDisk(): void {
  const upstream = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const href = input instanceof URL ? input.href : typeof input === 'string' ? input : input.url;
    if (href.startsWith('file:')) return new Response(await readFile(fileURLToPath(href)), { headers: { 'content-type': 'application/wasm' } });
    return upstream(input, init);
  };
  Reflect.deleteProperty(WebAssembly, 'instantiateStreaming');
}

const WASM = new URL('../../../../packages/wasm/pkg/ifc-lite_bg.wasm', import.meta.url);

/** The FZK-Haus sample, committed beside these helpers (the same file `pnpm fixtures` fetches to `tests/models/ara3d/`), so CI runs what reads it. */
export const FZK_HAUS = fileURLToPath(new URL('./__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));

/** Why `path` cannot be loaded here (the skip message), or false when it can. */
export function planModelMissing(path: string): string | false {
  if (!existsSync(path)) return `${path.split('/').pop()} not found: run \`pnpm fixtures\``;
  if (!existsSync(WASM)) return 'wasm bundle not built: run `pnpm build:wasm:fetch` (or `bash scripts/build-wasm.sh`) first';
  return false;
}

/** Check `planModelMissing(path)` first. `geometryHashes` turns on the per-element geometry fingerprints and world boxes the viewer turns on for a project (what WHATCHANGED compares). */
export async function loadPlanModel(path: string, options: { geometryHashes?: boolean } = {}): Promise<LoadedPlanModel> {
  const bytes = readFileSync(path);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const ds = await new IfcParser().parseColumnar(buffer);
  serveWasmFromDisk();
  const processor = new GeometryProcessor();
  await processor.init();
  if (options.geometryHashes) processor.enableGeometryHashes();
  const geometry = await processor.process(new Uint8Array(buffer));
  const maxExpressId = Math.max(...geometry.meshes.map((m) => m.expressId));
  useViewerStore.setState({
    models: new Map([['m', { id: 'm', name: 'm', ifcDataStore: ds, geometryResult: geometry, visible: true, idOffset: 0, maxExpressId }]]),
  } as never);
  const levels = levelsFromStoreys(modelLevels('m'));
  useProjectStore.setState({ levels });

  const idsByName = new Map<string, number>();
  for (const mesh of geometry.meshes) idsByName.set(ds.entities.getName(mesh.expressId), mesh.expressId);
  const nameOf = (id: number) => ds.entities.getName(id);
  const classOf = (id: number) => ds.entities.getTypeName(id);
  const bounds = geometry.coordinateInfo.shiftedBounds;

  const AXIS = { down: 'y', front: 'z', side: 'x' } as const;
  const planOf: LoadedPlanModel['planOf'] = async (view, options) => {
    const raw = options?.cut ?? await cutOf(view, options);
    const omits = options?.omits ?? 'view';
    const omit = omits === 'none' ? undefined : omits === 'main' ? (view.kind === 'plan' ? drawnBySymbol : undefined) : viewOmits(view);
    // What a drawing tab and a sheet do: the elements and lines the view hides are left out first (#33), the rest styled by GlobalId (#32).
    const shown = withoutHiddenElements(raw, view.graphics, renderIdGlobalId);
    return options?.references ? shown : styledDrawing(shown, view.graphics, partHostType, omit, null, null, null, renderIdGlobalId);
  };
  const cutOf = async (view: ProjectView, options?: { containers?: 'before' | 'ignore' }): Promise<Drawing2D> => {
    const resolved = sectionPlaneForView(view, bounds, levels);
    if (!resolved) throw new Error('the view does not resolve');
    const axis = AXIS[resolved.axis];
    const range = bounds.max[axis] - bounds.min[axis];
    const position = bounds.min[axis] + (resolved.position / 100) * range;
    // A plan sees down its manual view depth and up to the model's top; any other view projects through the whole model.
    const { constructionProjectionDepth } = viewDisplayOverrides(view);
    const below = view.kind === 'plan' ? planDepthBelowCut(constructionProjectionDepth ?? 0, position, bounds.max[axis]) : range;
    const above = view.kind === 'plan' ? Math.max(range, 1e-3) : 1e-3;
    const generator = new Drawing2DGenerator();
    await generator.initialize();
    const config = createSectionConfig(axis, position, {
      projectionDepth: below, clipProjectionBands: true, projectionBelowDepth: below, projectionAboveDepth: above, includeHiddenLines: true, scale: 100,
    });
    config.plane.flipped = resolved.flipped;
    const hiddenByContainer = options?.containers === 'ignore' ? null : containerHiddenIds(geometry.meshes, view.graphics);
    const meshes = hiddenByContainer ? geometry.meshes.filter((mesh) => !hiddenByContainer.has(mesh.expressId)) : geometry.meshes;
    return generator.generate(meshes, config, { includeHiddenLines: true, includeProjection: true, includeEdges: true, mergeLines: true, seeThrough: disciplineLeftOut(view, meshes) });
  };
  const drawnIds = (drawing: Drawing2D) => new Set<number>([...drawing.cutPolygons.map((p) => p.entityId), ...drawing.lines.map((l) => l.entityId)]);
  const drawnNames = (drawing: Drawing2D) => new Set([...drawnIds(drawing)].map(nameOf).filter(Boolean));
  const drawnClasses = (drawing: Drawing2D) => new Set([...drawnIds(drawing)].map(classOf).filter(Boolean));
  return { levels, idsByName, nameOf, classOf, planOf, drawnNames, drawnClasses, drawnIds };
}

/** Every wall of the loaded model states LoadBearing FALSE, as an edit of the session: a structural plan draws none of them. Returns the way back. */
export function wallsStatedNotBearing(model: LoadedPlanModel): () => void {
  const { models, mutationViews } = useViewerStore.getState();
  const edits = new MutablePropertyView(null, 'm');
  const ids = new Set([...models.values()].flatMap((m) => (m.geometryResult?.meshes ?? []).map((mesh) => mesh.expressId)));
  for (const id of ids) if (model.classOf(id).startsWith('IfcWall')) edits.setProperty(id, 'Pset_WallCommon', 'LoadBearing', false, PropertyValueType.Boolean);
  useViewerStore.getState().registerMutationView('m', edits);
  return () => useViewerStore.setState((s) => ({ mutationViews, mutationVersion: s.mutationVersion + 1 }));
}

/** The IfcOpenHouse sample, committed beside the FZK-Haus (the same file `pnpm fixtures` fetches to `tests/models/ara3d/`): one storey, a roof, no site. */
export const OPEN_HOUSE = fileURLToPath(new URL('./__fixtures__/IfcOpenHouse_IFC4.ifc', import.meta.url));
