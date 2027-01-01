/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Test-only: a project view's drawing as the app makes it, from real wasm
 * meshes. It takes the steps `ViewDrawingHost` takes: the view's plane
 * (`sectionPlaneForView`), its display overrides (`viewDisplayOverrides`) over
 * the store's default display options, the real `useDrawingGeneration` hook,
 * and `drawingShownBy`. Nothing is mocked; an IFC file is meshed with the
 * engine the viewer loads.
 */

import '@/test/setup-dom.js';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import type { SpatialHierarchy } from '@ifc-lite/data';
import type { IfcDataStore } from '@ifc-lite/parser';
import { GeometryProcessor, type GeometryResult } from '@ifc-lite/geometry';
import { useDrawingGeneration } from '@/hooks/useDrawingGeneration';
import { mergedSectionBounds } from '@/lib/section/section-distance';
import { getDefaultDrawing2DState } from '@/store/slices/drawing2DSlice';
import type { TypeVisibilityGate } from '@/store/typeVisibilityFilter';
import { TYPE_VISIBILITY_SEMANTIC_DEFAULTS } from '@/store/constants';
import { planLevelFloors } from '@bimvoice/ifcsheet';
import { sectionPlaneForView, type ViewSectionPlane } from '@/project/view-plane';
import { drawingRotationOf } from '@/project/building-rotation';
import { viewDisplayOverrides } from '@/project/view-drawings';
import { disciplineLeftOut } from '@/project/discipline-facts';
import { drawingShownBy } from '@/project/view-shown';
import type { ProjectLevel, ProjectView } from '@/project/types';

const WASM = new URL('../../../../packages/wasm/pkg/ifc-lite_bg.wasm', import.meta.url);

/** Meshes of an IFC file, from the engine; `null` when the wasm runtime is not built (`pnpm build:wasm:fetch`). */
export async function meshFile(file: URL): Promise<GeometryResult | null> {
  try { await Promise.all([access(WASM), access(file)]); } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return null;
  }
  const { default: init } = await import('@ifc-lite/wasm');
  await init({ module_or_path: await readFile(WASM) });
  const processor = new GeometryProcessor();
  try {
    await processor.init();
    return await processor.process(new Uint8Array(await readFile(file)));
  } finally {
    processor.dispose();
  }
}

/** The elements of `meshes` in reverse, each one's submeshes in the order its one geometry job made them (as the workers deliver them). */
export function elementsReversed<T extends { expressId: number; modelIndex?: number }>(meshes: readonly T[]): T[] {
  const byElement = new Map<string, T[]>();
  for (const m of meshes) {
    const key = `${m.modelIndex ?? 0}:${m.expressId}`;
    const list = byElement.get(key) ?? [];
    list.push(m);
    byElement.set(key, list);
  }
  return [...byElement.values()].reverse().flat();
}

/** The class toggles a fresh viewer starts with. */
const VIEWER_START: TypeVisibilityGate = TYPE_VISIBILITY_SEMANTIC_DEFAULTS;

/** The model bounds the views resolve against, as `ViewDrawingHost` reads them. */
export function boundsOf(geometry: GeometryResult) {
  return mergedSectionBounds(new Map(), geometry);
}

/** The drawing `view` shows (before any sheet), made the way an open view makes it (`planeOverride`: a plane the view cannot say, a flipped plan); with the model's `spatialHierarchy` (or its whole `dataStore`, which also tells a terrain from a tree) a plan is scoped to its storey, as in the app. */
export async function viewDrawing(view: Exclude<ProjectView, { kind: '3d' }>, geometry: GeometryResult, spatialHierarchy?: SpatialHierarchy, typeVisibility: TypeVisibilityGate = VIEWER_START, planeOverride: Partial<ViewSectionPlane> = {}, dataStore?: IfcDataStore, levels: readonly ProjectLevel[] = []): Promise<Drawing2D | null> {
  // The levels the host knows (`ViewDrawingHost`): a plan is cut on its level among them, and sees overhead up to the next one (`planLevelFloors`).
  // The rotation `ViewDrawingHost` turns a plan square to the building by: the walls', else the site's (`drawingRotationOf`), not the site's alone.
  const resolved = sectionPlaneForView(view, boundsOf(geometry), levels, drawingRotationOf(geometry));
  assert.ok(resolved, `view ${view.name} has no plane`);
  const plane = { ...resolved, ...planeOverride };
  const { showConstructionProjection, constructionProjectionDepth, overheadHeight } = viewDisplayOverrides(view);
  const displayOptions = { ...getDefaultDrawing2DState().drawing2DDisplayOptions, useSymbolicRepresentations: false, showConstructionProjection, constructionProjectionDepth, overheadHeight, levelFloors: planLevelFloors(view, levels) };
  const seeThroughIds = disciplineLeftOut(view, geometry.meshes);
  let drawing: Drawing2D | null = null;
  let run: (() => Promise<void>) | null = null;
  function Harness(): null {
    const { generateDrawing } = useDrawingGeneration({
      activeTool: 'select', geometryResult: geometry, ifcDataStore: dataStore ?? (spatialHierarchy ? { source: undefined as never, spatialHierarchy } : null), sectionPlane: plane!, displayOptions,
      typeVisibility, combinedHiddenIds: new Set<number>(), combinedIsolatedIds: null, computedIsolatedIds: null,
      models: new Map([['m0', { id: 'm0', visible: true }]]), panelVisible: false, drawing: null,
      setDrawing: (d) => { drawing = d; }, setDrawingStatus: () => {}, setDrawingProgress: () => {}, setDrawingError: () => {}, primary: false, terrainApart: true, seeThroughIds,
    });
    run = generateDrawing;
    return null;
  }
  const container = document.createElement('div');
  document.body.appendChild(container);
  let root: Root | null = null;
  try {
    root = createRoot(container);
    await act(async () => { root!.render(<Harness />); });
    assert.ok(run, 'the hook never rendered');
    await act(async () => { await run!(); });
  } finally {
    if (root) await act(async () => { root!.unmount(); });
    container.remove();
  }
  const generated = drawing as Drawing2D | null;
  return generated ? drawingShownBy(view, generated, levels) : null;
}

/**
 * Whether an interior elevation is closed at both ends of its wall: a vertical
 * cut line at each end of `crop` (within 1 cm of the wall face) covering the
 * room's height from floor to top (within 1 cm).
 */
export function closedEnds(drawing: Drawing2D, crop: { min: { x: number; y: number }; max: { x: number; y: number } }): { left: boolean; right: boolean } {
  const covered = (x: number) => {
    const spans = drawing.lines
      .filter((l) => l.category === 'cut' && Math.abs(l.line.start.x - x) < 0.01 && Math.abs(l.line.end.x - x) < 0.01)
      .map((l) => [Math.min(l.line.start.y, l.line.end.y), Math.max(l.line.start.y, l.line.end.y)] as const)
      .sort((a, b) => a[0] - b[0]);
    let reach = crop.min.y + 0.01;
    for (const [lo, hi] of spans) if (lo <= reach + 0.01) reach = Math.max(reach, hi);
    return reach >= crop.max.y - 0.01;
  };
  return { left: covered(crop.min.x), right: covered(crop.max.x) };
}
