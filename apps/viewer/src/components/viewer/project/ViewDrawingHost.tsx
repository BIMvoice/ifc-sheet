/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * One open drawing tab's own generator (phase 3b). It runs the viewer's
 * drawing pipeline (`useDrawingGeneration`, `primary: false`) on the
 * view's own plane and display overrides, and keeps the result in
 * `view-drawings.ts`, so every open view holds its drawing while other tabs
 * are in front.
 *
 * A view is independent of the 3D view's hide / isolate state, like a Revit
 * view: only the class-level visibility toggles (spaces, openings…) apply,
 * and the phases the view does not show (`project/phases.ts`).
 * Geometry is the federated set `DrawingRuntimeHost` publishes.
 */

import { useCallback, useEffect, useMemo, useRef, type ReactElement } from 'react';
import { useViewerStore } from '@/store';
import { useIfc } from '@/hooks/useIfc';
import { useDrawingGeneration } from '@/hooks/useDrawingGeneration';
import { useDrawingRuntime } from '@/lib/drawing/drawing-runtime';
import { mergedSectionBounds } from '@/lib/section/section-distance';
import { useProjectStore } from '@/project/project-store';
import { phaseHiddenIds, phaseViewOf } from '@/project/phase-view';
import { containerHiddenIds } from '@/project/view-containers';
import { sectionPlaneForView } from '@/project/view-plane';
import { disciplineLeftOut } from '@/project/discipline-facts';
import { drawingShownBy } from '@/project/view-shown';
import { followHatchesOnDrawing } from '@/drafting/hatch/follow-cut-hatches';
import { dropViewDrawing, generatesFromModel, patchViewDrawing, planeKey, useViewDrawings, viewDisplayOverrides } from '@/project/view-drawings';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { planLevelFloors } from '@bimvoice/ifcsheet';
import type { ProjectView } from '@/project/types';
import { drawingRotationOf } from '@/project/building-rotation';

const NO_HIDDEN = new Set<number>();
const FALLBACK_PLANE = { axis: 'down' as const, position: 50, flipped: false };

export function ViewDrawingHost({ view }: { view: Exclude<ProjectView, { kind: '3d' }> }): ReactElement | null {
  // A drafting view has no model behind it: nothing to generate, and no hooks to run for it.
  return generatesFromModel(view) ? <ModelDrawingHost view={view} /> : null;
}

function ModelDrawingHost({ view }: { view: Exclude<ProjectView, { kind: '3d' }> }): null {
  const viewId = view.id;
  const { geometryResult } = useDrawingRuntime();
  const { ifcDataStore } = useIfc();
  const models = useViewerStore((s) => s.models);
  const legacyGeometry = useViewerStore((s) => s.geometryResult);
  const typeVisibility = useViewerStore((s) => s.typeVisibility);
  const sharedOptions = useViewerStore((s) => s.drawing2DDisplayOptions);
  const levels = useProjectStore((s) => s.levels);
  const drawing = useViewDrawings((s) => s.byView[viewId]?.drawing ?? null);

  // Resolve the view's plane against the live bounds; keyed so an identical
  // plane keeps its object identity and the generator sees no change.
  const bounds = mergedSectionBounds(models, legacyGeometry);
  // A plan drawn square to the building turns by the way its walls run, else the site's rotation (`drawingRotationOf`), as the engine's does.
  const resolved = sectionPlaneForView(view, bounds, levels, drawingRotationOf(geometryResult));
  const key = planeKey(resolved);
  const planeRef = useRef<{ key: string; plane: typeof FALLBACK_PLANE | NonNullable<typeof resolved> }>({ key: '', plane: FALLBACK_PLANE });
  if (planeRef.current.key !== key) planeRef.current = { key, plane: resolved ?? FALLBACK_PLANE };
  const sectionPlane = planeRef.current.plane;

  // A view that draws by phase leaves the elements of the phases it does not show out of the generator's input
  // (as a hidden element is), so they occlude, hatch and symbolize nothing. A new set regenerates the drawing.
  const phaseSource = useProjectStore((s) => s.phaseSource);
  const mutationVersion = useViewerStore((s) => s.mutationVersion);
  const phases = view.graphics?.phases;
  const hiddenByPhase = useMemo(
    () => phaseHiddenIds(geometryResult?.meshes, phaseViewOf(phases ? { phases } : undefined, phaseSource)) ?? NO_HIDDEN,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a Status edit (mutationVersion) changes the phases; `phases` is read by its shown set
    [geometryResult, phases?.show.join(), phaseSource, mutationVersion],
  );

  // A view limited to spatial containers (#933) leaves the rest out the same way: before the generator, so what is left out hides no line of what stays.
  const containers = view.graphics?.containers;
  const hiddenByContainer = useMemo(
    () => containerHiddenIds(geometryResult?.meshes, containers ? { containers } : undefined),
    // `containers` is read by its lists; a model edit (mutationVersion) can move an element to another container
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [geometryResult, containers?.only?.join(), containers?.hidden?.join(), mutationVersion, models],
  );
  const hiddenIds = useMemo(
    () => (hiddenByContainer ? new Set([...hiddenByPhase, ...hiddenByContainer]) : hiddenByPhase),
    [hiddenByPhase, hiddenByContainer],
  );

  const { showConstructionProjection, constructionProjectionDepth, overheadHeight } = viewDisplayOverrides(view);
  // A plan sees overhead only up to where the storey above begins, as the engine's sheets do (`planLevelFloors`).
  const floorsAround = planLevelFloors(view, levels);
  const ownFloor = floorsAround?.own;
  const nextFloor = floorsAround?.next;
  const levelFloors = useMemo(() => (ownFloor === undefined || nextFloor === undefined ? null : { own: ownFloor, next: nextFloor }), [ownFloor, nextFloor]);
  const displayOptions = useMemo(
    () => ({ ...sharedOptions, showConstructionProjection, constructionProjectionDepth, overheadHeight, levelFloors }),
    [sharedOptions, showConstructionProjection, constructionProjectionDepth, overheadHeight, levelFloors],
  );

  // The generator's drawing is kept whole; the view stores it as it shows it (hidden lines, outline).
  const generated = useRef<Drawing2D | null>(null);
  const interior = view.kind === 'elevation' ? view.interior : undefined;
  // A discipline plan is framed on what its filter keeps (#257); `drawingShownBy` is the one place that says how.
  const discipline = view.kind === 'plan' ? view.discipline : undefined;
  const disciplineLevel = view.kind === 'plan' ? view.level.elevation : undefined;
  // What the discipline leaves out is cut (the plan keeps its place) but hides nothing of what the plan draws.
  const leftOut = useMemo(() => disciplineLeftOut(view, geometryResult?.meshes),
    // `view` is read by its discipline and its level; an edited LoadBearing or storey (mutationVersion) changes what is left out.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [geometryResult, discipline, disciplineLevel, levels, mutationVersion, models]);
  // The same elements keep their list, so an edit that leaves nothing else out does not draw the plan again.
  const seeThrough = useRef(leftOut);
  if (seeThrough.current.length !== leftOut.length || seeThrough.current.some((id, i) => id !== leftOut[i])) seeThrough.current = leftOut;
  const shownOf = useCallback((d: Drawing2D) => drawingShownBy(view, d, levels),
    // `view` is read through `drawingShownBy`; it is re-read when one of the parts of it that decide the drawing changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [view.kind, view.showHidden, view.detail, view.kind === 'plan' ? view.cutHeight : undefined, view.kind === 'plan' ? view.showLowerFloor : undefined, interior, discipline, disciplineLevel, levels]);
  const setDrawing = useCallback((d: Drawing2D | null) => {
    generated.current = d;
    const shown = d ? shownOf(d) : null;
    patchViewDrawing(viewId, { drawing: shown, madeFrom: geometryResult });
    // Hatches made from cut elements follow the new drawing (#988).
    if (shown) followHatchesOnDrawing(viewId, shown);
  }, [viewId, shownOf, geometryResult]);
  useEffect(() => {
    if (!generated.current) return;
    const shown = shownOf(generated.current);
    patchViewDrawing(viewId, { drawing: shown });
    followHatchesOnDrawing(viewId, shown);
  }, [viewId, shownOf]);
  const setDrawingStatus = useCallback((status: 'idle' | 'generating' | 'ready' | 'error') => patchViewDrawing(viewId, { status }), [viewId]);
  const setDrawingProgress = useCallback((progress: number, phase: string) => patchViewDrawing(viewId, { progress, phase }), [viewId]);
  const setDrawingError = useCallback((error: string | null) => patchViewDrawing(viewId, { error, ...(error ? { status: 'error' as const } : {}) }), [viewId]);

  useDrawingGeneration({
    geometryResult,
    ifcDataStore,
    sectionPlane,
    displayOptions,
    typeVisibility,
    combinedHiddenIds: hiddenIds,
    combinedIsolatedIds: null,
    computedIsolatedIds: null,
    models,
    // An open tab keeps its drawing current; an unresolved view (level not loaded) does not generate.
    panelVisible: resolved !== null,
    activeTool: 'select',
    drawing,
    setDrawing,
    setDrawingStatus,
    setDrawingProgress,
    setDrawingError,
    primary: false,
    terrainApart: true,
    seeThroughIds: seeThrough.current,
  });

  // An empty model (no geometry, no bounds) is not an error: the view is a bare work plane.
  const hasGeometry = bounds !== null;
  useEffect(() => {
    if (!key && hasGeometry) patchViewDrawing(viewId, { status: 'error', error: 'This view cannot resolve: its level is not in the loaded models.' });
  }, [key, viewId, hasGeometry]);
  useEffect(() => () => dropViewDrawing(viewId), [viewId]);
  return null;
}
