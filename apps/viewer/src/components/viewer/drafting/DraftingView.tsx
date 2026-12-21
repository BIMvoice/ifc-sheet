/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A drawing tab's drafting view (phase 4): the view's own generated
 * drawing (`Drawing2DCanvas`, as the Drawing panel renders it), the
 * drafted entities and command previews over it, and the command line.
 */

import { useEffect, useMemo, useRef, useState } from 'react';

import { isGeometry } from '@/drafting/types';
import { AXIS_NAME, screenToDrawing, type SectionAxisName } from '@/drafting/frame';
import { parsePat } from '@/drafting/hatch/pattern';

import { viewPlaneConfig, viewWorkPlane } from '@/project/view-plane-config';

import { mergedSectionBounds } from '@/lib/section/section-distance';

import { FileDown, Layers, Maximize2, Redo2, Undo2 } from 'lucide-react';
import { openStandards } from '@/project/standards-dialog-store';
import { useTranslation } from '@/i18n';

import { viewportState } from '@/project/viewport-state';
import { ViewportState } from '../wall/ViewportState';

import { IconButton } from '@/components/ui/icon-button';

import { Drawing2DCanvas } from '@/components/viewer/Drawing2DCanvas';

import { useFocusOnFinding } from './useFocusOnFinding';
import { targetFitTransform, type DraftingTarget } from './drafting-target';
export type { DraftingTarget };
import { useDrawingRuntime } from '@/lib/drawing/drawing-runtime';

import { useViewControls } from '@/hooks/useViewControls';

import { useViewerStore } from '@/store';

import { useProjectStore } from '@/project/project-store';

import { EMPTY_VIEW_DRAWING, useViewDrawings } from '@/project/view-drawings';

import type { ProjectView } from '@/project/types';

import { referencesIn } from '@/drafting/references';
import { draftsOfView } from '@/drafting/draft-store';

import { redoEarliest, undoLatest } from '@/project/unified-undo';

import {
  attachDraftingView,
  currentLayerId,
  baseDraftSettings,
  patchDraftSettings,
  pressEscape,
  runningCommand,
  setCurrentLayer,
  useDraftingSession,
  pickEntity,
  setDraftSelection,
} from '@/drafting/session';
import { DraftOverlay } from './DraftOverlay';
import { SelectionStyleCard } from './SelectionStyleCard';
import { SnapToggles } from './SnapToggles';
import { Toggle } from './Toggle';

import { modelHighlight } from './drafting-shapes';

import { useDraftingProviders } from './useDraftingProviders';

import { DraftingPrompt } from './ToolPrompt';

import { gripCursor, useDraftingPointer } from './useDraftingPointer';

import { useDraftingKeys } from './useDraftingKeys';
import { submitTypedLine } from './typed-line';

import { DraftPropertiesPanel } from './DraftPropertiesPanel';

import { SelectionBar } from './SelectionBar'; import { TypedValueMarks } from './TypedValueMarks';
import { ModifyBar } from './ModifyBar';
import { useDrawingContextMenu } from './DrawingContextMenu';
import { TurnHandle } from './TurnHandle';
import { gripsOf } from '@/drafting/grips';
import { dropWidthAt } from '@/drafting/text-wrap-edit';

import { grippable } from '@/drafting/section-link';

import { cropClipPath, isDetailMark, selectedDetailGrips } from '@/drafting/detail-mark';

import { selectedSectionBand } from '@/drafting/section-depth';


import { useModelCommandBridge } from './ModelCommandLayer';

import { OpeningSymbolsLayer, useOpeningSymbols } from './OpeningSymbolsLayer';
import { CutHatchLayer } from './CutHatchLayer';
import { MembraneLayer } from './MembraneLayer';
import { OnDrawingText } from './OnDrawingText';

import { RoofPlanLayer } from '../roof/RoofPlanLayer';
import { GridLayer } from './GridLayer';
import { ContourLabelsLayer, useContourOverlays, useViewDrawing } from './useViewDrawing';
import { UnderlayLayer, useSnapReferences } from './UnderlayLayer';
import { RegionSelectHint } from './RegionSelectHint';
import { UnderlayPanel } from './UnderlayPanel';

import { roofAtPoint } from '@/project/roof-plan';

import { editRoofBlock } from '@/project/roof-block';

import { useRoofDialog } from '@/project/roof-dialog-store';

import { exportViewDxf } from './view-dxf';

import { viewOmits } from '@/project/discipline-facts';

import { planOverlays } from '@/project/plan-overlays';
import { graphicStandardOf } from '@/drafting/graphic-standard';

import { cutMaterialName, viewMaterials } from '@/project/material-resolver';

import { membraneOverlays } from '@/project/membrane-overlays';
import { partHostType } from '@/project/part-host';

import { phaseMeshes, phaseViewOf } from '@/project/phase-view';
import { isFreeText, resolveDetailLevel, resolveViewGraphics } from '@bimvoice/ifcsheet';
import { cutHatches, hiddenClasses, styledDrawing } from '@/project/view-graphics';
import { materialOf } from '@/project/view-styler';
import { useLinesDrawnOnce, useViewCanvasStyler } from './useViewCanvasStyler';
import { renderIdGlobalId } from '@/project/element-guid';
import { withoutHiddenElementMeshes } from '@/project/view-element-filter';
import { useHiddenElementsUi } from './useHiddenElementsUi';
import { ElementGraphicsBar } from './ElementGraphicsBar';
import { HiddenGhostLayer } from './HiddenGhostLayer';
import { schemeResultOf } from '@/project/view-colour-scheme';

import { capturePointer } from '@/lib/pointer-capture';

import { useCommandRuntime } from '@/lib/commands/modeling/runtime';
import { useLiveSymbolContext } from '@/siteplan/site-frame';
import { useChangeHighlight } from '../whatchanged/useChangeHighlight';
import { DEFAULT_VIEW_SCALE } from '@/project/viewport-annotation';

const NO_SHEET_TRANSFORM = { current: null };

/**
 * `bare`: the drawing alone, as IfcSheet shows it inside a sheet: no toolbar,
 * no property grid; only the prompt line stays, it carries the tools' choices.
 */
export function DraftingView({ view, bare = false, target }: { view: Exclude<ProjectView, { kind: '3d' }>; bare?: boolean; target?: DraftingTarget }) {
  const { t } = useTranslation();
  const entry = useViewDrawings((s) => s.byView[view.id]) ?? EMPTY_VIEW_DRAWING;
  const { drawing, status } = entry;
  const showHiddenLines = useViewerStore((s) => s.drawing2DDisplayOptions.showHiddenLines);
  const allDrafts = useProjectStore((s) => s.drafts);
  const layers = useProjectStore((s) => s.draftLayers);
  const views = useProjectStore((s) => s.views);
  const selection = useDraftingSession((s) => s.selection);
  const ortho = useDraftingSession((s) => s.ortho || s.orthoHeld);
  const orthoToggled = useDraftingSession((s) => s.ortho);
  useDraftingSession((s) => s.revision);
  const dimAlign = baseDraftSettings().dimAlign;
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState('');

  const levels = useProjectStore((s) => s.levels);
  const models = useViewerStore((s) => s.models);
  const legacyGeometry = useViewerStore((s) => s.geometryResult);
  // The drawing's own plane; without a drawing (an empty project) the view's work plane.
  const modelBounds = useMemo(() => mergedSectionBounds(models, legacyGeometry), [models, legacyGeometry]);
  const fallbackPlane = useMemo(() => viewPlaneConfig(view, levels, mergedSectionBounds(models, legacyGeometry)), [view, levels, models, legacyGeometry]);
  const plane = drawing?.config.plane ?? fallbackPlane ?? undefined;
  const axis: SectionAxisName = target?.axis ?? (plane ? AXIS_NAME[plane.axis] : 'down');
  const liveSymbols = useLiveSymbolContext(plane, axis, view.scale ?? DEFAULT_VIEW_SCALE);
  const sectionPlane = useMemo(() => ({ axis, position: plane?.position ?? 0, flipped: plane?.flipped ?? false }), [axis, plane]);
  // Pinned: a regenerated drawing (an element added, edited) keeps the user's framing. No
  // automatic fit while a BIM tool is drawing — the clicks would land somewhere else.
  const bimRunning = useCommandRuntime().command !== null;
  const openedEmpty = useRef(mergedSectionBounds(models, legacyGeometry) === null).current;
  const { viewTransform, setViewTransform, fitToView } = useViewControls({
    drawing, sectionPlane, containerRef, panelVisible: !bimRunning, status, sheetEnabled: false, activeSheet: null,
    isPinned: true, cachedSheetTransformRef: NO_SHEET_TRANSFORM,
    // Opened on a model with no geometry yet: the first element drawn must not move the view under the cursor.
    initialFit: !openedEmpty,
  });

  // What is missing: a finding about model elements brings the view here, zoomed to them and with them highlighted.
  useFocusOnFinding(view.id, drawing, axis, containerRef, setViewTransform);

  // No drawing to fit to: start at 1 m ≈ 40 px around the origin of the work plane.
  useEffect(() => {
    if (drawing || !containerRef.current) return;
    const { width, height } = containerRef.current.getBoundingClientRect();
    if (target) {
      setViewTransform((t) => (t.scale === 1 && t.x === 0 && t.y === 0 ? targetFitTransform(target, width, height) : t));
      return;
    }
    setViewTransform((t) => (t.scale === 1 && t.x === 0 && t.y === 0 ? { scale: 40, x: width / 2, y: height / 2 } : t));
  }, [drawing, setViewTransform, target]);

  const entities = useMemo(() => draftsOfView(view.id, allDrafts, layers), [allDrafts, layers, view.id]);
  const entityShapes = useMemo(() => entities.flatMap((e) => (isGeometry(e.shape) ? [e.shape] : [])), [entities]);
  // The view's graphics (its template's, then its own preset and category overrides over them, #44), applied to its drawing.
  const viewTemplates = useProjectStore((st) => st.viewTemplates);
  const graphics = useMemo(() => resolveViewGraphics(view, viewTemplates), [view, viewTemplates]);
  // The detail level (#444): the view's own, its template's, else the one its scale gives; the sheets resolve it the same way (at the viewport's scale).
  const detail = useMemo(() => resolveDetailLevel(graphics, view.scale), [graphics, view.scale]);
  const runtimeGeometry = useDrawingRuntime().geometryResult;
  const materialsTable = useProjectStore((st) => st.materials);
  const mutationVersionForMaterials = useViewerStore((st) => st.mutationVersion);
  const phaseSource = useProjectStore((st) => st.phaseSource);
  // The view's phases (a Status edit counts): which elements it shows, and each one's phase.
  const phases = useMemo(() => {
    void mutationVersionForMaterials;
    return phaseViewOf(graphics, phaseSource);
  }, [graphics, phaseSource, mutationVersionForMaterials]);
  const hidden = useMemo(() => hiddenClasses(graphics), [graphics]);
  const planSymbols = useOpeningSymbols({ plane: view.kind === 'plan' ? plane ?? null : null, drawing: null, hidden, phases, graphics, detail, level: view.kind === 'plan' ? view.level : undefined }); // made once: its layer draws them, and no hidden line is drawn through a window (#557)
  const viewDrawing = useViewDrawing(drawing, view, models, runtimeGeometry, graphics, detail, planSymbols); const contourLabels = useContourOverlays(viewDrawing, view);
  const references = useSnapReferences(viewDrawing, view.id);
  const discipline = view.kind === 'plan' ? view.discipline : undefined;
  const shown = useMemo(() => {
    void materialsTable; void mutationVersionForMaterials;
    return viewDrawing ? styledDrawing(viewDrawing, graphics, partHostType, viewOmits(view), viewMaterials(viewDrawing), phases, schemeResultOf(view, viewDrawing, runtimeGeometry?.meshes), renderIdGlobalId, cutMaterialName) : null;
  }, [viewDrawing, graphics, detail, view.kind, discipline, materialsTable, mutationVersionForMaterials, phases, runtimeGeometry]);
  // Each face's and line's style: the view's one styler, its sheets' too (#34).
  const canvasStyler = useViewCanvasStyler(graphics, shown); const drawn = useLinesDrawnOnce(graphics, shown); // each segment once, as its sheets draw it
  const hatches = useMemo(() => (shown ? cutHatches(shown, graphics, undefined, materialOf) : []), [shown, graphics]);

  useDraftingProviders({ view, drawing: viewDrawing, references, entities, plane, levels, scale: viewTransform.scale });
  useEffect(() => {
    // Annotation sizes are paper sizes at the view's scale (the settings read as at 1:100). After the providers: a command started on attaching (`startWhenAttached`, #842) reads this view's elements.
    attachDraftingView(view.id, axis, (min, max) => (references ? referencesIn(references, min, max) : []), (view.scale ?? 100) / 100);
  }, [view.id, axis, references, view.scale]);
  const patternText = useProjectStore((s) => s.hatchPatterns ?? '');
  const extraPatterns = useMemo(() => parsePat(patternText).patterns, [patternText]);
  const selectedModelIds = useViewerStore((s) => s.selectedEntityIds);
  const selectedModelId = useViewerStore((s) => s.selectedEntityId);
  const highlight = useMemo(() => modelHighlight(drawing, new Set([...selectedModelIds, ...(selectedModelId === null || selectedModelId === undefined ? [] : [selectedModelId])])), [drawing, selectedModelIds, selectedModelId]);
  const changed = useChangeHighlight(drawing);

  // The selection's grips (a handful of entities at most) and the on-canvas editing bar.
  const selected = useMemo(() => entities.filter((e) => selection.has(e.id)), [entities, selection]);
  // A selected section symbol also shows the depth band, with its one handle on the viewing side.
  const sectionBand = useMemo(() => selectedSectionBand(selection, entities, views, modelBounds), [selection, entities, views, modelBounds]);
  // A selected detail mark shows the grips of its area.
  const detailMark = useMemo(() => selectedDetailGrips(selection, entities, views), [selection, entities, views]);
  const grips = useMemo(() => {
    const own = selected.length <= 20 ? grippable(selected.filter((e) => !isDetailMark(e, views)), entities, views).flatMap((e) => gripsOf(e.id, e.shape, e.params, isFreeText(e))) : [];
    return [...own, ...(sectionBand ? [sectionBand.grip] : []), ...(detailMark?.grips ?? [])];
  }, [selected, entities, views, sectionBand, detailMark]);
  const [editingText, setEditingText] = useState(false);
  useEffect(() => setEditingText(false), [selection]);
  const { state, handlers } = useDraftingPointer({ containerRef, transform: viewTransform, setTransform: setViewTransform, axis, entityShapes, references, grips });
  const workPlane = useMemo(() => viewWorkPlane(view, plane ?? null, levels), [view, plane, levels]);
  const bim = useModelCommandBridge({ view, plane: workPlane, transform: viewTransform, axis, containerRef });
  const { showHidden, setShowHidden, pickingLine, setPickingLine, ghosts, hideLineAt, showElement, showLineEntry } = useHiddenElementsUi({ view, drawing, shown, graphics, models, containerRef, transform: viewTransform, axis });
  // A running BIM tool takes the left button; panning, zoom and the cursor stay the drafting view's.
  const contextMenu = useDrawingContextMenu(containerRef);
  const pointer = {
    ...handlers, ...contextMenu.handlers,
    onPointerDown: (e: React.PointerEvent) => {
      if (pickingLine && e.button === 0) {
        hideLineAt(e);
        return;
      }
      if (e.button === 0 && bim.feed('down', e)) capturePointer(e.currentTarget as HTMLElement, e.pointerId);
      else handlers.onPointerDown(e);
    },
    onPointerMove: (e: React.PointerEvent) => {
      bim.feed('move', e);
      handlers.onPointerMove(e);
    },
    onPointerUp: (e: React.PointerEvent) => {
      if (e.button === 0) bim.feed('up', e);
      handlers.onPointerUp(e);
    },
  };
  const submit = () => { submitTypedLine(text, state.cursor); setText(''); };
  useDraftingKeys({ inputRef, setText, submit: () => submitTypedLine('', state.cursor) });

  const exportDxf = () => exportViewDxf({
    view, drawing: shown, axis, drafts: entities, layers, extraPatterns, symbols: liveSymbols,
    overlays: [...(plane ? planOverlays(view, plane, withoutHiddenElementMeshes(phaseMeshes(runtimeGeometry?.meshes, phases), graphics, renderIdGlobalId), useProjectStore.getState().symbolFlips, hidden, shown, undefined, graphicStandardOf(useProjectStore.getState().graphicStandard).pens, detail, graphics, extraPatterns) : []), ...contourLabels, ...membraneOverlays(shown)],
  });

  const command = runningCommand();
  const preview = state.selectionDrag?.preview ?? (command && state.cursor && command.preview ? command.preview(state.cursor, entities.find((e) => e.id === state.hoverId) ?? null) : []);

  return (
    <div className="flex h-full w-full flex-col">
      {bare ? null : <div className="flex shrink-0 items-center gap-1 h-9 px-2 border-b border-zinc-200 dark:border-zinc-800 text-xs">
        <span className="font-semibold truncate">{view.name}</span>
        <span className="flex-1" />
        <SnapToggles />
        <Toggle active={dimAlign} label={t('drafting.dimAlign')} onClick={() => patchDraftSettings({ dimAlign: !dimAlign })} />
        <select
          aria-label={t('drafting.layer')}
          className="h-6 rounded-sm border border-zinc-300 dark:border-zinc-700 bg-transparent px-1"
          value={currentLayerId()}
          onChange={(e) => setCurrentLayer(e.target.value)}
        >
          {layers.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
        <UnderlayPanel viewId={view.id} />
        <IconButton label={t('standards.open')} className="size-7" onClick={() => openStandards('layers')}><Layers className="size-4" /></IconButton>
        <IconButton label={t('drafting.undo')} className="size-7" onClick={undoLatest}><Undo2 className="size-4" /></IconButton>
        <IconButton label={t('drafting.redo')} className="size-7" onClick={redoEarliest}><Redo2 className="size-4" /></IconButton>
        <IconButton label={t('drafting.fit')} className="size-7" onClick={fitToView}><Maximize2 className="size-4" /></IconButton>
        <IconButton label={t('drafting.exportDxf')} className="size-7" onClick={exportDxf}><FileDown className="size-4" /></IconButton>
      </div>}
      <div
        ref={containerRef}
        data-drafting-canvas
        // Always white paper, as the drawing canvas paints it: drafted ink stays visible in dark mode.
        className={`relative min-h-0 flex-1 overflow-hidden bg-white touch-none ${gripCursor(state) === 'grabbing' ? 'cursor-grabbing' : gripCursor(state) === 'grab' ? 'cursor-grab' : 'cursor-none'}`}
        data-grip-cursor={gripCursor(state) ?? undefined}
        {...pointer}
        onDoubleClick={(e) => {
          const rect = containerRef.current?.getBoundingClientRect();
          const p = screenToDrawing({ x: e.clientX - (rect?.left ?? 0), y: e.clientY - (rect?.top ?? 0) }, viewTransform, axis);
          // Double-click a text's width handle: it unwraps (#978); an annotation: select it and edit its text in place.
          if (!runningCommand() && dropWidthAt(grips, p, 7 / viewTransform.scale)) return;
          const hit = runningCommand() ? null : pickEntity(p, 6 / viewTransform.scale);
          if (hit && !isGeometry(hit.shape)) {
            setDraftSelection(new Set([hit.id]));
            setTimeout(() => setEditingText(true), 0);
            return;
          }
          // Inside a roof's outline (nothing drafted hit): enter the roof as a block.
          const roof = !hit && !runningCommand() && view.kind === 'plan' && plane ? roofAtPoint(view, plane, p) : null;
          if (roof !== null && !useRoofDialog.getState().editing) editRoofBlock(roof);
        }}
      >
        {/* A detail shows only its area of the drawing and of the symbols derived from the model. */}
        <div className="absolute inset-0" style={view.detail ? { clipPath: cropClipPath({ min: view.detail.min, max: view.detail.max }, viewTransform, axis) } : undefined}>
        {target?.underlay(viewTransform)}
        {drawn ? (
          <Drawing2DCanvas
            drawing={drawn}
            transform={viewTransform}
            showHiddenLines={showHiddenLines}
            styler={canvasStyler}
            sectionAxis={axis}
          />
        ) : null}
        <UnderlayLayer viewId={view.id} transform={viewTransform} axis={axis} />
        <CutHatchLayer hatches={hatches} extraPatterns={extraPatterns} transform={viewTransform} axis={axis} schemeUnit={(view.scale ?? 100) / 1000} />
        <MembraneLayer shapes={shown?.membranes} transform={viewTransform} axis={axis} />
        {ghosts ? <HiddenGhostLayer ghosts={ghosts} transform={viewTransform} axis={axis} onShowElement={showElement} onShowLine={showLineEntry} /> : null}
        <ViewportState state={viewportState(entry, view.kind)} />
        <OpeningSymbolsLayer plane={view.kind === 'plan' || view.kind === 'elevation' || view.kind === 'section' ? plane ?? null : null} drawing={view.kind === 'plan' ? null : shown} hidden={hidden} phases={phases} graphics={graphics} detail={detail} level={view.kind === 'plan' ? view.level : undefined} transform={viewTransform} axis={axis} symbols={view.kind === 'plan' ? planSymbols : undefined} />
        <RoofPlanLayer view={view} plane={view.kind === 'plan' ? plane ?? null : null} transform={viewTransform} axis={axis} />
        <GridLayer view={view} plane={plane ?? null} drawing={shown} transform={viewTransform} axis={axis} />
        <ContourLabelsLayer overlays={contourLabels} view={view} transform={viewTransform} axis={axis} />
        </div>
        <DraftOverlay
          entities={entities}
          layers={layers}
          selection={selection}
          hoverId={command?.previewsHover && preview.length > 0 ? null : state.hoverId}
          preview={preview} ghosts={command?.ghosts?.()}
          snap={state.snap}
          tracking={state.tracking}
          cursor={state.cursor}
          orthoLabel={command?.basePoint() ? t(orthoToggled ? 'drafting.orthoCursor.on' : ortho ? 'drafting.orthoCursor.held' : 'drafting.orthoCursor.off') : null}
          window={state.window} lasso={state.lasso}
          highlight={highlight} changes={changed}
          extraPatterns={extraPatterns}
          transform={viewTransform}
          axis={axis}
          paperUnit={(view.scale ?? 100) / 1000}
          hiddenLayers={view.hiddenLayers} levelNames={view.levelNames}
          grips={grips}
          gripDrag={state.gripDrag}
          sectionBand={sectionBand}
          crop={view.detail}
          symbols={liveSymbols}
        />
        <RegionSelectHint hidden={!!command} />
        <OnDrawingText transform={viewTransform} axis={axis} /><TypedValueMarks viewId={view.id} entities={entities} transform={viewTransform} axis={axis} />
        {target ? null : <ElementGraphicsBar viewId={view.id} graphics={graphics} extraPatterns={extraPatterns} showHidden={showHidden} onShowHidden={setShowHidden} pickingLine={pickingLine} onPickLine={setPickingLine} />}
        {selected.length === 1 && !state.gripDrag && !state.selectionDrag ? (
          <SelectionBar entity={selected[0]} transform={viewTransform} axis={axis} editing={editingText} onEditingChange={setEditingText} areaWidth={containerRef.current?.clientWidth ?? 800} />
        ) : null}
        {/* IfcSheet shows the drawing bare, with no toolbar, so the underlay panel (#457) sits on the canvas here. */}
        {bare ? <div className="absolute right-2 top-2 z-20 cursor-default text-zinc-900" onPointerDown={(e) => e.stopPropagation()}><UnderlayPanel viewId={view.id} /></div> : null}
        {selected.length > 0 && !state.gripDrag && !state.selectionDrag?.drag && !command ? <TurnHandle viewId={view.id} selection={selection} transform={viewTransform} axis={axis} turn={state.selectionDrag?.turn ?? null} cursor={state.cursor} /> : null}
        {selected.length > 0 && !state.gripDrag && !state.selectionDrag ? <ModifyBar entities={selected} transform={viewTransform} axis={axis} areaWidth={containerRef.current?.clientWidth ?? 800} /> : null}
        {bare ? (selected.length > 0 ? <SelectionStyleCard entities={selected} layers={layers} /> : null) : <DraftPropertiesPanel entities={entities.filter((e) => selection.has(e.id))} layers={layers} extraPatterns={extraPatterns} />}
      </div>
      {contextMenu.menu}
      <DraftingPrompt ref={inputRef} value={text} onChange={setText} onSubmit={submit} onEscape={() => { setText(''); pressEscape(); }} />
    </div>
  );
}
