/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What a sheet's viewports show: each placed view's drawing styled by its own
 * graphics (door and window symbols, roofs and membranes on plans), its
 * drafts with level marks read now and the cross-reference marks (a section's
 * "1 / A-301", the ground plan's elevation marks) made from the sheets as they
 * are now, and the schedules, road drawings and
 * legends placed beside them. The sheet editor and the Wall's sheets both
 * draw through this, so a sheet looks the same wherever it hangs.
 */

import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useShallow } from 'zustand/react/shallow';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { awaitsPlanSlots, drawnBoundsOf, withPlanSlots, atBelowGround, atDetailLevel, boundsAbout, closedOutlines, resolveBelowGround, withoutHiddenInWindows, boundsInRoom, drawingNumbers, elevationMarkPlan, markStyleOf, resolveDetailLevel, resolveViewGraphics, turnOf, withoutHiddenOnShapes, withLevelName } from '@bimvoice/ifcsheet';
import { parsePat } from '@/drafting/hatch/pattern';
import { useProjectStore } from '@/project/project-store';
import { useViewerStore } from '@/store';
import { registerViewportBoxes } from '@/project/sheet-viewport-boxes';
import { useSetExtent } from '@/project/set-extent';
import { autoFits, setPlanSlots, viewportBox } from '@/project/sheets';
import { estimatedBox } from '@/project/sheet-refit';
import { useViewDrawings } from '@/project/view-drawings';
import { heldInModelOrder } from '@/lib/drawing/generation/model-order';
import { draftsOfView } from '@/drafting/draft-store';
import { settleLevelDrafts } from '@/drafting/level-sync';
import { levelResolverFor } from '@/drafting/level-resolver';
import { isRasterView } from '@/project/axonometric';
import { isAutosaveRasterRef } from '@/project/autosave-rasters';
import { viewScreenUp } from '@/project/view-screen-up';
import { crossReferenceBoxes } from '@/drafting/cross-ref-title-boxes';
import { fitWithCrossReferences, withCrossReferences, type PlanCrossRefInput } from '@/drafting/cross-ref-plan';
import type { ProjectSheet, ProjectView, SheetViewport, ViewRaster } from '@/project/types';
import { hiddenClasses, styledDrawing } from '@/project/view-graphics';
import { renderIdGlobalId } from '@/project/element-guid';
import { withoutHiddenElementMeshes, withoutHiddenElements } from '@/project/view-element-filter';
import { schemeResultOf } from '@/project/view-colour-scheme';
import { withSurfaceFills } from '@/project/view-surface-fills';
import { withViewContours } from '@/project/view-contours';
import { phaseMeshes, phaseViewOf } from '@/project/phase-view';
import { partHostType } from '@/project/part-host';
import { viewOmits } from '@/project/discipline-facts';
import { cutMaterialName, viewMaterials } from '@/project/material-resolver';
import { membraneOverlays } from '@/project/membrane-overlays';
import { planOverlays, solidSymbolShapes, type PlanOverlay } from '@/project/plan-overlays';
import { contourOverlays } from '@/project/contour-overlay';
import { useSheetLocale } from '@/project/units-and-numbers';
import { withViewPlanSymbols } from '@/project/plan-symbols';
import { useDrawingRuntime } from '@/lib/drawing/drawing-runtime';
import { entityStyles } from '@/project/model-styles';
import { useSheetSchedules } from '../joinery/ScheduleGraphic';
import { useSheetCivilDrawings } from '../civil/CivilDrawingGraphic';
import { useSheetLegends } from '../legend/LegendGraphic';
import { useGraphicStandard } from '@/project/graphic-standard-actions';
import { modelRoom } from './model-room';
import type { ViewportContent } from './SheetPaper';
import { memoOn, sharedMemo } from './shared-memo';
import { siteBounds, useSheetSite } from '../siteplan/useSheetSite';

/** The raster capture a 3D view prints as, when it prints as one and has been captured (and, after an autosave restore, read back). */
function rasterOf(view: ProjectView | undefined): ViewRaster | undefined {
  const raster = view && isRasterView(view) ? view.raster ?? undefined : undefined;
  return raster && !isAutosaveRasterRef(raster.href) ? raster : undefined;
}

interface StyledViewport { drawing: Drawing2D | null; overlays: PlanOverlay[] }

const styledMemo = sharedMemo<StyledViewport>();
const fittedMemo = sharedMemo<Drawing2D>();
const crossRefMemo = sharedMemo<PlanCrossRefInput>();

export interface SheetContent {
  content: (vp: SheetViewport) => ViewportContent;
  /** A viewport's box on the paper, mm. */
  boxOf: (vp: SheetViewport) => { width: number; height: number };
}

export interface SheetContentOptions {
  /**
   * Take a newly generated drawing in a deferred render (`useDeferredValue`), which React splits
   * into short tasks and lets input go first. For the Wall, where views land one by one while the
   * user scrolls (#154); a caller that reads the paper as soon as a view is ready (an issue's
   * capture, the sheet editor) keeps the default, which draws the drawing in the same render.
   */
  deferDrawings?: boolean;
}

/** The parsed patterns of the project's text, one array per text: a memo keyed on them survives a remount (the Wall hangs sheets as outlines). */
let lastPatternText: string | null = null;
let lastPatterns: ReturnType<typeof parsePat>['patterns'] = [];
function parsedPatterns(text: string): ReturnType<typeof parsePat>['patterns'] {
  if (text !== lastPatternText) { lastPatterns = parsePat(text).patterns; lastPatternText = text; }
  return lastPatterns;
}

export function useSheetContent(sheet: ProjectSheet, { deferDrawings = false }: SheetContentOptions = {}): SheetContent {
  const views = useProjectStore((s) => s.views);
  // The view templates (#44): a template edited redraws every viewport whose view follows it.
  const viewTemplates = useProjectStore((s) => s.viewTemplates);
  const drafts = useProjectStore((s) => s.drafts);
  // Only this sheet's drawings: a progress tick, or another sheet's view landing, leaves the sheet as it is (#154).
  const placedViewIds = useMemo(() => (sheet.viewports ?? []).map((vp) => vp.viewId), [sheet.viewports]);
  const liveDrawings = useViewDrawings(useShallow((s) => placedViewIds.map((id) => s.byView[id]?.drawing ?? null)));
  const deferredDrawings = useDeferredValue(liveDrawings);
  const sheetDrawings = deferDrawings ? deferredDrawings : liveDrawings;
  // A sheet of plans shows none of them until all are drawn, and is then sized to what they draw (`plan-slots.ts`): no plan is
  // shown where it will not stay. The sizing is written before the browser paints (`useLayoutEffect`), so nothing moves on screen.
  const statuses = useViewDrawings(useShallow((s) => placedViewIds.map((id) => s.byView[id]?.status ?? 'idle')));
  const slotExtent = useSetExtent((s) => s.extent);
  // Done: failed, or made and in hand here (the Wall takes a drawing one render late, `deferDrawings`, and the sheet waits for that render too).
  const holding = slotExtent !== null && awaitsPlanSlots(sheet, views, slotExtent, (id) => {
    const i = placedViewIds.indexOf(id);
    return statuses[i] === 'error' || (statuses[i] === 'ready' && sheetDrawings[i] != null);
  });
  const drawingOf = useMemo(() => new Map(placedViewIds.map((id, i) => [id, holding ? null : sheetDrawings[i]])), [placedViewIds, sheetDrawings, holding]);
  useLayoutEffect(() => {
    if (holding || !slotExtent) return;
    const sized = withPlanSlots(sheet, views, slotExtent, (id) => drawnBoundsOf(liveDrawings[placedViewIds.indexOf(id)]));
    if (sized !== sheet) setPlanSlots(sized, sheet);
  }, [holding, slotExtent, sheet, views, liveDrawings, placedViewIds]);
  // Each placed view as its own graphics style it: styled drawing and (plans) door / window symbols and roofs.
  const flips = useProjectStore((s) => s.symbolFlips);
  const standard = useGraphicStandard();
  // Door and window symbols follow the catalogue and the symbol mapping.
  const joineryTypes = useProjectStore((s) => s.joineryTypes);
  const joineryMapping = useProjectStore((s) => s.joineryMapping);
  // And the direction of their opening lines (#870), which the symbols read from the project store.
  const openingLines = useProjectStore((s) => s.openingLines);
  const materialsTable = useProjectStore((s) => s.materials);
  const phaseSource = useProjectStore((s) => s.phaseSource);
  const mutationVersion = useViewerStore((s) => s.mutationVersion);
  // The project's own hatch patterns: the panes of an elevation's windows can be hatched with one (#980).
  const patternText = useProjectStore((s) => s.hatchPatterns ?? '');
  const extraPatterns = parsedPatterns(patternText);
  const { geometryResult } = useDrawingRuntime();
  const sheetLocale = useSheetLocale();
  // Linked models in their own style (#96): follows the loaded models and the project's model list.
  const loadedModels = useViewerStore((s) => s.models);
  const projectModels = useProjectStore((s) => s.models);
  const styleOf = useMemo(() => entityStyles(useViewerStore.getState(), projectModels), [loadedModels, projectModels]);
  // A viewport is styled again only when its own drawing, view or scale changed, or one of the shared inputs
  // did: views land one at a time and the others on the sheet keep what they had, and the sheet editor
  // reuses what the Wall styled (`styledMemo`, #154).
  const styled = useMemo(() => {
    const out = new Map<string, StyledViewport>();
    for (const vp of sheet.viewports ?? []) {
      if (out.has(vp.viewId)) continue;
      const view = views.find((v) => v.id === vp.viewId);
      const raw = drawingOf.get(vp.viewId) ?? null;
      const style = (): StyledViewport => {
        const graphics = resolveViewGraphics(view, viewTemplates);
        const phases = phaseViewOf(graphics, phaseSource);
        // What the view hides element by element (#33) is left out first, so no hatch, membrane or symbol is made for it.
        // The detail level (#444) at the viewport's scale, the function the headless sheets call (`sheetGraphic`).
        const detail = resolveDetailLevel(graphics, vp.scale);
        const kept = raw ? atBelowGround(atDetailLevel(withViewPlanSymbols(withoutHiddenElements(withViewContours(raw, view, loadedModels, geometryResult, { scale: vp.scale, locale: sheetLocale }), graphics, renderIdGlobalId), view, graphics), detail), resolveBelowGround(graphics)) : null;
        // In the model's order, as the cut's meshes are (`heldInModelOrder`): the symbols and the surfaces come out in the order of the meshes they are read from.
        const modelMeshes = heldInModelOrder(geometryResult?.meshes);
        const symbolMeshes = withoutHiddenElementMeshes(phaseMeshes(modelMeshes, phases), graphics, renderIdGlobalId);
        const symbols = view && kept ? planOverlays(view, kept.config.plane, symbolMeshes, flips, hiddenClasses(graphics), kept, vp.scale, standard.pens, detail, graphics, extraPatterns) : [];
        // No hidden line is drawn through a plan's window (#557): cut at the frames its symbols draw, as the engine's sheets do (`window-hidden.ts`).
        const windows = view?.kind === 'plan' && view.discipline !== 'roof' ? symbols.filter((o) => o.ifcType === 'IfcWindow').flatMap((o) => closedOutlines(o.shapes)) : [];
        // Nor under a symbol's solid line (`withoutHiddenOnShapes`): the symbol draws that edge as seen.
        const plain = kept ? withoutHiddenOnShapes(withoutHiddenInWindows(kept, windows), solidSymbolShapes(symbols)) : null;
        const styledKept = plain ? styledDrawing(plain, graphics, partHostType, viewOmits(view), viewMaterials, phases, schemeResultOf(view, plain, modelMeshes), renderIdGlobalId, cutMaterialName) : null;
        // The coloured style of an elevation or section (#499): the visible surfaces in the materials' colours, under the linework.
        const drawing = styledKept ? withSurfaceFills(styledKept, view, graphics, symbolMeshes, hiddenClasses(graphics), materialsTable ?? []) : null;
        const overlays = [...symbols, ...(view?.kind === 'plan' ? contourOverlays(kept, vp.scale, sheetLocale) : []), ...membraneOverlays(drawing)];
        return { drawing, overlays };
      };
      out.set(vp.viewId, raw
        ? memoOn(styledMemo, raw, [view, viewTemplates, vp.scale, geometryResult, loadedModels, flips, mutationVersion, materialsTable, phaseSource, joineryTypes, joineryMapping, openingLines, standard, sheetLocale, extraPatterns], style)
        : style());
    }
    return out;
  }, [sheet.viewports, views, viewTemplates, drawingOf, geometryResult, loadedModels, flips, mutationVersion, materialsTable, phaseSource, joineryTypes, joineryMapping, openingLines, standard, sheetLocale]);
  const placedSchedules = useSheetSchedules(sheet);
  const placedCivil = useSheetCivilDrawings(sheet);
  // A mark prints the number its reference reads now, not the one cached when the view was last open.
  const levels = useProjectStore((s) => s.levels);
  const draftLayers = useProjectStore((s) => s.draftLayers);
  const settledDrafts = useCallback((viewId: string) => {
    const view = views.find((v) => v.id === viewId);
    const own = draftsOfView(viewId, drafts, draftLayers);
    // Read through the frame the drawings were cut in: a section's mark prints a height of the model, not of the meshes.
    if (!view) return own;
    // With the storey's name each mark prints, so the frame of the viewport holds the words too.
    return settleLevelDrafts(own, levelResolverFor(view, levels, drawingOf.get(viewId)?.config.plane, geometryResult?.coordinateInfo))
      .map((d) => { const shape = withLevelName(d.shape, view, levels); return shape === d.shape ? d : { ...d, shape }; });
  }, [views, drafts, draftLayers, levels, drawingOf, geometryResult]);
  const placedLegends = useSheetLegends(sheet);
  // A site plan's plot and footprint; its viewport fits and centres on the whole plot (`siteBounds`).
  const rawDrawing = useCallback((viewId: string) => drawingOf.get(viewId) ?? null, [drawingOf]);
  const sites = useSheetSite(placedViewIds, views, drafts, rawDrawing);
  // Cross-references are derived here, at draw time, from the sheets as they are: nothing of them is stored on the plan.
  const sheets = useProjectStore((s) => s.sheets);
  const viewIds = useMemo(() => new Set(views.map((v) => v.id)), [views]);
  const numbers = useMemo(() => drawingNumbers(sheet, viewIds), [sheet, viewIds]);
  const ground = useMemo(() => elevationMarkPlan(views), [views]);
  // Section and elevation marks are headed as the project's graphic standard says (#447).
  const markStyle = markStyleOf(standard);
  // A plan's drawing counts only inside the room the layout made for it (the engine's `boundsInRoom`): a survey marker the framing left out
  // of the extent is clipped, as in the engine's PDF, not framed, and the elevation marks stand round the building, not round the marker.
  const extent = slotExtent;
  const inRoom = useCallback((vp: SheetViewport, bounds: Drawing2D['bounds']) => {
    const view = extent ? views.find((v) => v.id === vp.viewId) : undefined;
    // Only a viewport the layout centred (`center`): one centred on its drawing would move with its bounds.
    return view && extent && vp.center ? boundsInRoom(view, vp.center, bounds, extent) : bounds;
  }, [extent, views]);
  // One input per view and scale while nothing it reads changes, so `withCrossReferences` places a viewport's marks once,
  // not once each for what is drawn, the fitted extent and the box (#154). The input is shared between sheets mounted at
  // different times (`crossRefMemo`): marks are in paper millimetres and do not depend on the zoom, so a sheet that
  // the Wall hangs as an outline and then draws again, or the sheet editor opening it, finds them already placed.
  const crossRefInput = useMemo(() => {
    return (vp: SheetViewport): PlanCrossRefInput => {
      const raw = drawingOf.get(vp.viewId) ?? null;
      const view = views.find((v) => v.id === vp.viewId);
      const overlays = styled.get(vp.viewId)?.overlays;
      const screenUp = viewScreenUp(vp.viewId);
      const bounds = raw ? inRoom(vp, raw.bounds) : undefined;
      return memoOn(crossRefMemo, raw ?? view ?? views, [vp.viewId, vp.scale, screenUp, view, views, sheets, ground?.id, drafts, levels, raw, overlays, markStyle, bounds?.min.x, bounds?.min.y, bounds?.max.x, bounds?.max.y], () => ({
        drafts: settledDrafts(vp.viewId), view, views, sheets, groundPlanId: ground?.id,
        bounds, viewportScale: vp.scale, overlays, screenUp, markStyle, turn: raw ? turnOf(raw.config.plane) : 0,
      }));
    };
  }, [settledDrafts, views, sheets, drawingOf, ground, styled, drafts, levels, markStyle, inRoom]);
  const draftsFor = useCallback((vp: SheetViewport) => withCrossReferences(crossRefInput(vp)), [crossRefInput]);
  // What an auto-fit viewport frames: the drawing, the plot of a site plan and the drafts the sheet draws, the cross-references included (#140, #243).
  // `content` (what is drawn and centred) and `boxOf` (the crop) both read it, so they cannot disagree.
  // A plan centred on the model (`center`) lands off its own middle: its bounds are made even about that point (`boundsAbout`), so the box,
  // centred on the viewport's position, holds the whole building where it lands (A-102 of a second large model (6 sheets) was cut off at its frame).
  // Only an auto-fit viewport: a box sized by hand is a crop, and its drawing stays framed as the person left it.
  const held = useCallback((vp: SheetViewport, bounds: Drawing2D['bounds']) => (vp.center && autoFits(vp) ? boundsAbout(inRoom(vp, bounds), vp.center, vp.scale) : inRoom(vp, bounds)), [inRoom]);
  const fittedBounds = useCallback((vp: SheetViewport, bounds: Drawing2D['bounds']) => {
    const fitted = fitWithCrossReferences(vp, siteBounds(held(vp, bounds), sites.get(vp.viewId)), crossRefInput(vp));
    // The box is centred on the viewport, the plan on its own centre: a chain on one side only lay past the box and was cut (the engine prints it whole).
    return vp.center && autoFits(vp) ? boundsAbout(fitted, vp.center, vp.scale) : fitted;
  }, [sites, crossRefInput, held]);
  // The same refitted drawing object while its bounds are the same, so a viewport's pens (memoised on it) are kept.
  const siteDrawing = useCallback((vp: SheetViewport): Drawing2D | null => {
    const drawing = styled.get(vp.viewId)?.drawing ?? null;
    if (!drawing) return null;
    const bounds = fittedBounds(vp, drawing.bounds);
    if (bounds === drawing.bounds) return drawing;
    return memoOn(fittedMemo, drawing, [bounds.min.x, bounds.min.y, bounds.max.x, bounds.max.y], () => ({ ...drawing, bounds }));
  }, [styled, fittedBounds]);
  // A box sized by hand is a crop of its own.
  const roomOf = useCallback((vp: SheetViewport) => {
    const bounds = autoFits(vp) ? styled.get(vp.viewId)?.drawing?.bounds : undefined;
    return bounds && modelRoom(bounds, inRoom(vp, bounds), vp.scale);
  }, [styled, inRoom]);
  const content = useCallback((vp: SheetViewport): ViewportContent => ({
    schedule: placedSchedules.get(vp.viewId),
    civil: placedCivil.get(vp.viewId),
    legend: placedLegends.get(vp.viewId),
    view: views.find((v) => v.id === vp.viewId),
    raster: rasterOf(views.find((v) => v.id === vp.viewId)),
    drawing: siteDrawing(vp),
    room: roomOf(vp),
    drafts: draftsFor(vp),
    drawingNumber: numbers.get(vp.id),
    markBoxes: crossReferenceBoxes(crossRefInput(vp)),
    overlays: styled.get(vp.viewId)?.overlays,
    site: vp.keyPlanOf ? undefined : sites.get(vp.viewId),
    styleOf,
    // Waiting for the sheet's other plans (`awaitsPlanSlots`): the first says so, the rest are not drawn.
    ...(holding ? { held: vp.id === sheet.viewports?.[0]?.id ? 'label' as const : 'quiet' as const } : {}),
  }), [views, styled, draftsFor, crossRefInput, numbers, placedSchedules, placedCivil, placedLegends, siteDrawing, roomOf, sites, styleOf, holding, sheet.viewports]);

  // Each auto-fit viewport's box as last drawn, at the scale it was drawn at. While the sheet's plans are drawn (`holding`, on
  // opening the sheet or after a cut height changed) no plan has a drawing in hand, and the stand-in box (120 × 80 mm) shrank
  // a plan about its centre: a click, a double-click or an Alt + wheel turn on its edge went past it, and two of four quick
  // turns were lost (plan-cut-height-drag-451). It keeps the box it was drawn in, or, never drawn at this scale, the box the
  // model's extent takes at its scale (`estimatedBox`); once drawn, the drawing's own box again.
  const drawnBoxes = useRef(new Map<string, { scale: number; width: number; height: number }>());
  useLayoutEffect(() => {
    for (const vp of sheet.viewports ?? []) {
      const drawing = drawingOf.get(vp.viewId);
      if (drawing && autoFits(vp)) drawnBoxes.current.set(vp.id, { scale: vp.scale, ...viewportBox(vp, fittedBounds(vp, drawing.bounds)) });
    }
  }, [sheet.viewports, drawingOf, fittedBounds]);
  const undrawnBox = useCallback((v: SheetViewport) => {
    const kept = autoFits(v) ? drawnBoxes.current.get(v.id) : undefined;
    return kept && kept.scale === v.scale ? { width: kept.width, height: kept.height } : estimatedBox(v, views, slotExtent);
  }, [views, slotExtent]);
  const boxOf = useCallback((v: SheetViewport) => {
    const placed = placedSchedules.get(v.viewId) ?? placedCivil.get(v.viewId) ?? placedLegends.get(v.viewId);
    const drawing = drawingOf.get(v.viewId);
    return placed ? ('fit' in placed && placed.fit ? { width: placed.fit.box.w, height: placed.fit.box.h } : { width: placed.width, height: placed.height }) : drawing ? viewportBox(v, fittedBounds(v, drawing.bounds)) : undrawnBox(v);
  }, [placedSchedules, placedCivil, placedLegends, drawingOf, fittedBounds, undrawnBox]);
  // Code outside React (the legend placement) measures the sheet's viewports with this same box (#267).
  useEffect(() => registerViewportBoxes(sheet.id, boxOf), [sheet.id, boxOf]);
  return { content, boxOf };
}
