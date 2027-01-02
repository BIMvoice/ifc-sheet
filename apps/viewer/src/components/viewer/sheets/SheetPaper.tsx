/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A sheet drawn in paper millimetres: frame, title block and viewports.
 * The same SVG is shown on screen (scaled by CSS) and exported, so the
 * export is exactly what the user sees, at true scale.
 *
 * A viewport draws its view's generated drawing with pen weights by line
 * category (cut 0.5 mm, seen 0.25 mm, hidden 0.18 mm dashed), cut areas
 * toned, then the view's drafted geometry and annotations, clipped to the
 * viewport box.
 */

import { forwardRef, Fragment, memo, useId, useMemo } from 'react';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { useTranslation } from '@/i18n';
import { drawingToScreen, type SectionAxisName, type ViewTransform } from '@/drafting/frame';
import { isGeometry, type DraftEntity, type DraftLayer } from '@/drafting/types';
import { printsPastCrop } from './detail-dimensions';
import type { HatchPattern } from '@/drafting/hatch/pattern';
import { drawingAreaIn, frameOf, frameRect, titleBlockRect, type Rect as PaperRect } from '@/project/sheet-frame';
import { mmPerMetre, paperOf, viewportBox } from '@/project/sheets';
import { annotationAtFactor, annotationFactor, viewportPaperUnit } from '@/project/viewport-annotation';
import type { ProjectSheet, SheetViewport } from '@/project/types';
import { hasTrueScale } from '@/project/axonometric';
import { shapePath } from '../drafting/DraftOverlay';
import { AnnotationGraphics } from '../drafting/AnnotationGraphics';
import { cadKindOf, layerTags, lineTags, penTags } from './dxf-tags';
import { entityPen, layerShows, lookOf, overrideKey } from '@/drafting/styles';
import { useProjectStore } from '@/project/project-store';
import { resolvedDraft } from '@/project/parametric-text';
import { namedView } from '@/drafting/named-view';
import { SheetStatusGraphic } from './SheetStatusGraphic';
import { TitleBlockGraphic } from './TitleBlockGraphic';
import { useSheetParamLookup } from './useSheetParams';
import { currentRevisionOf, printsAtCurrentRevision, sheetRevisions } from '@/project/revisions';
import { RevisionTable } from './RevisionTable';
import { viewportPens } from './viewport-pens';
import { dxfIgnore, SchemeHatchDxf } from './SchemeHatchDxf';
import { appViewStyler } from '@/project/view-styler';
import { useViewerStore } from '@/store';
import { memoOn } from './shared-memo';
import { pensMemo, sharedCoverLines } from './sheet-memos';
import { useHeld, useLinesMerged } from './usePensAhead';
import { AXIS_NAME, dxfMarkTag, falseTopMark, flattenShape, resolveViewGraphics, sheetNoteLines, symbolOverhangs, symbolsClipped, viewportHiddenLayers, viewTitleLayout, type ViewTitleLayout, withReferenceLayer } from '@bimvoice/ifcsheet';
import { useGraphicStandard } from '@/project/graphic-standard-actions';
import { cadPenContext } from '@/project/cad-layer-material';
import { dxfCadRules } from '@bimvoice/ifcsheet/dxf';
import { useDxfExportOptions } from './dxf-export-options';
import { OverlayPaths } from './OverlayPaths';
import { ChangeHighlightOf } from '../whatchanged/useChangeHighlight';
import { matrixText, printedUnderlays, underlayMatrix } from '@/underlay/underlay';
import { DxfUnderlayTexts } from '@/underlay/DxfUnderlayTexts';
import { DXF_UNDERLAY_PEN_MM, dxfUnderlayRuns, printedDxfUnderlays } from '@bimvoice/ifcsheet/underlay';
import { symbolsOffLines } from '@/project/plan-overlays';
import { ScheduleGraphic, type PlacedSchedule } from '../joinery/ScheduleGraphic';
import { CellMarks } from './CellMarks';
import { CivilDrawingGraphic } from '../civil/CivilDrawingGraphic';
import { LegendGraphic } from '../legend/LegendGraphic';
import type { LegendLayout } from '@/legend/legend-layout';
import type { CivilLayout } from '@/civil/civil-drawings';
import { useLiveSymbolContext, useSiteFrame } from '@/siteplan/site-frame';
import { coordinateLabels } from '@/siteplan/site-symbols';
import { useSheetLocale } from '@/project/units-and-numbers';
import { useDraftPaperBoxes } from './draft-boxes';
import { ViewportMarks, viewportMarkShapes, viewportTitleBox } from './ViewportMarks';
import { keyPlanHighlight, viewportExtent, type Rect } from '@/siteplan/key-plan';
import { KeyPlanHighlight, SiteOverlay } from '../siteplan/SiteGraphics';
import { SiteBalance } from '../siteplan/SiteBalance';
import { roomOnPaper } from './model-room';
import type { ViewportContent } from './viewport-content';
export type { ViewportContent } from './viewport-content';
import { HeldPlans } from './HeldPlans';

/** The cut axis a drawing is put on paper by (`viewportTransform`), from its plane's axis: the engine's one table. */
export { AXIS_NAME };


interface SheetPaperProps {
  sheet: ProjectSheet;
  projectName: string;
  content: (viewport: SheetViewport) => ViewportContent;
  layers: readonly DraftLayer[];
  extraPatterns: readonly HatchPattern[];
  selectedViewportId: string | null;
  /** On-screen pixels per millimetre; the export sets real `mm` units instead. */
  pxPerMm: number;
  /** Lines and annotations drawn on the sheet itself, paper millimetres. */
  sheetDrafts?: readonly DraftEntity[];
  /** Print only the clouds of the sheet's current revision (an issue's option); older revisions' clouds are left off. */
  currentCloudsOnly?: boolean;
  /** The date an issue is dated: the title block prints it as the sheet's date. */
  issueDate?: string;
}

/** The viewport's drawing → paper transform: the chosen (or drawing's) centre at the viewport centre. */
export function viewportTransform(vp: SheetViewport, drawing: Drawing2D | null, axis: SectionAxisName): ViewTransform {
  const s = mmPerMetre(vp);
  const b = drawing?.bounds;
  const c = vp.center ?? (b ? { x: (b.min.x + b.max.x) / 2, y: (b.min.y + b.max.y) / 2 } : { x: 0, y: 0 });
  const kx = axis === 'side' ? -1 : 1;
  const ky = axis !== 'down' ? -1 : 1;
  return { scale: s, x: vp.x - c.x * kx * s, y: vp.y - c.y * ky * s };
}

/** The paper box of two opposite corners. */
const paperBox = (a: { x: number; y: number }, b: { x: number; y: number }) => ({ x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y) });

/** The drawing's number in a ring at the start of its title, at the title's text size (mm): the number a mark elsewhere names. The ring is placed by `viewTitleLayout`, the same function the engine's PDF and DXF use. */
function TitleNumber({ number, size }: { number: NonNullable<ViewTitleLayout['number']>; size: number }) {
  const { ring } = number;
  return (
    <g {...penTags('VIEWPORT-LABELS', 0.25)}>
      <rect x={ring.x} y={ring.y} width={ring.w} height={ring.h} rx={ring.r} fill="none" stroke="#000" strokeWidth={0.25} />
      <text x={number.at.x} y={number.at.y} fontSize={size * 0.8} fontWeight={700} textAnchor="middle" fontFamily="ui-sans-serif, system-ui, sans-serif" fill="#000">{number.text}</text>
    </g>
  );
}

const ViewportGraphic = memo(function ViewportGraphic({ sheetId, lookup, vp, content, layers, extraPatterns, selected, drawingArea, highlight = null }: {
  sheetId: string; /** What `{Name}` means on this sheet: a note on the view names the project's text values (#832). */ lookup: (name: string) => string | undefined; vp: SheetViewport; content: ViewportContent; layers: readonly DraftLayer[]; extraPatterns: readonly HatchPattern[]; selected: boolean;
  /** The frame above the title block, paper mm: the marks stay inside it (`drawingAreaIn`). */
  drawingArea: PaperRect;
  /** On a key plan: the part its keyed viewport shows, paper mm. */
  highlight?: Rect | null;
}) {
  const { t: tr } = useTranslation();
  const { view, drawing } = content;
  const drafts = useMemo(() => content.drafts.filter((d) => !falseTopMark(view, d)).map((d) => resolvedDraft(d, lookup)), [content.drafts, lookup, view]);
  const standard = useGraphicStandard();
  const axis: SectionAxisName = drawing ? AXIS_NAME[drawing.config.plane.axis] : 'down';
  const t = viewportTransform(vp, drawing, axis);
  const projectCadLayers = useProjectStore((s) => s.cadLayers);
  // The sheet's DXF layers by element (#831): the element layer standard is the project's own rules' fallback, and the pens carry what it matches on.
  const dxfLayers = useDxfExportOptions((s) => s.layers);
  const cadLayers = useMemo(() => dxfCadRules(projectCadLayers, dxfLayers), [projectCadLayers, dxfLayers]);
  const allUnderlays = useProjectStore((s) => s.underlays);
  const allDxfUnderlays = useProjectStore((s) => s.dxfUnderlays);
  // The graphics the view draws with: its template's, then its own over them (#44).
  const viewTemplates = useProjectStore((s) => s.viewTemplates);
  const graphics = useMemo(() => resolveViewGraphics(view, viewTemplates), [view, viewTemplates]);
  // The view's one styler (#34), the drafting view's too; a new one whenever what it styles from changes (the models, for property rules).
  const models = useViewerStore((s) => s.models);
  const mutationVersion = useViewerStore((s) => s.mutationVersion);
  const styler = useMemo(() => appViewStyler(graphics, drawing, standard, content.styleOf), [graphics, drawing, standard, content.styleOf, models, mutationVersion]);
  // A heavy view's lines are merged in a worker first (`pens-ahead.ts`): until they are, the viewport keeps the pens and symbols it shows (none, the first time) and is marked.
  const merged = useLinesMerged(drawing?.lines, styler);
  // Shared with every other component that pens this drawing the same way (`shared-memo.ts`): opening a sheet reuses the Wall's pens (#154).
  const pens = useHeld(useMemo(
    () => (!merged ? null : drawing ? memoOn(pensMemo, drawing, [graphics, vp, axis, extraPatterns, cadLayers, content.styleOf, standard, styler],
      () => viewportPens(drawing, graphics, viewportTransform(vp, drawing, axis), axis, extraPatterns, cadPenContext(cadLayers), content.styleOf, standard, styler, vp.scale / 1000)) : []),
    [merged, drawing, graphics, vp, axis, extraPatterns, cadLayers, content.styleOf, standard, styler],
  )) ?? [];
  const box = viewportBox(vp, drawing?.bounds ?? null);
  const left = vp.x - box.width / 2;
  const top = vp.y - box.height / 2;
  const clipId = `vp-${vp.id}`;
  // Where the drawing's origin is on the paper, and paper millimetres per metre (`modelPoint`): a DXF at model size reads the viewport back through it (#831).
  const dxfFrame = (() => {
    const o = drawingToScreen({ x: 0, y: 0 }, t, axis), ex = drawingToScreen({ x: 1, y: 0 }, t, axis);
    return `${o.x} ${o.y} ${Math.abs(ex.x - o.x)}`;
  })();
  // A detail shows exactly its area (the drawing is centred on it); every other view, its box.
  const clip = view?.detail
    ? (() => {
        const w = ((view.detail.max.x - view.detail.min.x) * 1000) / vp.scale;
        const h = ((view.detail.max.y - view.detail.min.y) * 1000) / vp.scale;
        return { x: vp.x - w / 2, y: vp.y - h / 2, width: w, height: h };
      })()
    : { x: left, y: top, width: box.width, height: box.height };
  const room = content.room ? roomOnPaper(content.room, (p) => drawingToScreen(p, t, axis), clip) : null; // the model's own crop, past which only what is drafted prints
  const { book, groups } = useDraftingStandards();
  // A layer shows in a viewport by its own switch, its group's, its view's and the viewport's (`viewportHiddenLayers`).
  const layerColor = new Map(withReferenceLayer(layers).map((l) => [l.id, layerShows(l, groups, { view: viewportHiddenLayers(view, vp) }) ? l.color : null]));
  const layerById = new Map(withReferenceLayer(layers).map((l) => [l.id, l])); // the derived marks' layer joins the project's
  // Annotation prints at the paper size it was drawn for, whatever scale the viewport shows the view at.
  const paperUnit = viewportPaperUnit(vp.scale);
  const factor = annotationFactor(vp.scale, view?.scale);
  // Scale bar, north arrow and coordinate points follow this viewport's scale and the model (`siteplan/live-symbols.ts`).
  const live = useLiveSymbolContext(drawing?.config.plane, axis, vp.scale);
  // A key plan is the whole plan alone: no drafting on it, only the outline of the part keyed.
  const keyPlan = vp.keyPlanOf !== undefined;
  // The pictures this sheet prints under the view (#457): chosen per sheet, drawn beneath the linework with the same transform.
  const underlays = keyPlan || !view ? [] : printedUnderlays(allUnderlays, view.id, sheetId);
  // The DXF linework under the view (#547): the layers that are on, in the layer's colour, by the same transform; the engine's PDF prints the same lines (`dxf-underlay-sheet.ts`).
  const dxfUnderlays = keyPlan || !view ? [] : printedDxfUnderlays(allDxfUnderlays, view.id, sheetId);
  // The north arrow and scale bar the viewport asks for, the engine's shapes (`viewport-marks.ts`): the arrow in the drawing's corner, the bar on its title's line; a site plan's in a free spot clear of its plot and footprint (`site-marks.ts`, #430), as the PDF and DXF place them.
  const north = useSiteFrame().north;
  const sheetLocale = useSheetLocale();
  const draftBoxes = useDraftPaperBoxes({ drafts, factor, toPaper: (p) => drawingToScreen(p, t, axis), clip, shows: (d) => !keyPlan && layerColor.get(d.layerId) !== null, pastCrop: (d) => printsPastCrop(view, d) });
  const siteLabels = content.site ? coordinateLabels(drafts, factor, t, axis, live, layerColor) : undefined;
  const titleText = keyPlan ? tr('site.keyPlan.label') : hasTrueScale(view) ? tr('sheets.viewportLabel', { name: view?.name ?? '?', scale: vp.scale }) : tr('sheets.viewportLabelNoScale', { name: view?.name ?? '?' });
  // The title stands under what is drawn and under the marks that stand there, as the engine's PDF places it (`viewTitleLayout`, `viewportTitleBox`).
  // A plan's door and window symbols are drawn whole, past its box too, and the title keeps clear of what reaches out (`symbolsClipped`, #831): a door
  // that opens out of the building keeps its leaf and swing. The rest of the overlays stay clipped.
  const overlays = useHeld(useMemo(() => (!merged ? null : keyPlan ? [] : symbolsOffLines(content.overlays ?? [], drawing ? sharedCoverLines(drawing, styler) : [])), [merged, keyPlan, content.overlays, drawing, styler])) ?? []; // symbols off the wall lines, as the engine's sheets
  // A window's painted panes (#980) go over the surfaces and cut fills and under every line.
  const panes = overlays.filter((o) => o.fill !== undefined);
  const isFill = (p: (typeof pens)[number]) => p.surface || p.fill !== null;
  const penPath = (p: (typeof pens)[number], i: number) => (
    <Fragment key={`${isFill(p) ? 'f' : 'l'}${i}`}>
      <path {...penTags(p.layer, p.width, !!p.dash, p.stroke ?? '#000000', p)} {...dxfIgnore(p)} data-surface={p.surface ? 'true' : undefined} data-dxf-fill={p.solid ? 'solid' : undefined} d={p.d} fill={p.fill ?? 'none'} fillRule="nonzero" stroke={p.stroke ?? 'none'} strokeWidth={p.width} strokeDasharray={p.dash} strokeLinejoin="round" />
      <SchemeHatchDxf pen={p} />
    </Fragment>
  );
  const whole = symbolsClipped(view) ? [] : overlays.filter((o) => o.layer === 'SYMBOLS');
  const overhangs = whole.flatMap((o) => symbolOverhangs(o.shapes.map((s) => { const f = flattenShape(s); return (f.closed ? [...f.pts, f.pts[0]] : f.pts).map((p) => drawingToScreen(p, t, axis)); }), { x: left, y: top, w: box.width, h: box.height }));
  const markBoxes = [...(content.markBoxes ?? []).map((b) => paperBox(drawingToScreen(b.min, t, axis), drawingToScreen(b.max, t, axis))), ...overhangs, ...draftBoxes];
  const draftNode = (e: DraftEntity) => {
    const color = layerColor.get(e.layerId);
    return color === null ? null : isGeometry(e.shape)
      ? <PenPath key={e.id} layer={layerById.get(e.layerId)} params={e.params} d={shapePath(e.shape, t, axis)} color={color ?? '#000'} mark={dxfMarkTag(e)} />
      : <g key={e.id} {...layerTags(layerById.get(e.layerId), cadKindOf(e.shape))} {...printOnly(layerById.get(e.layerId))} {...dxfMarkTag(e)} data-names-view={namedView(e)}><AnnotationGraphics shape={annotationAtFactor(e.shape, factor)} color={color ?? '#000'} selected={false} transform={t} axis={axis} extraPatterns={extraPatterns} strokeScale={0.25} look={lookOf(book, e.params)} paperUnit={paperUnit} symbols={live} levelNames={view?.levelNames} /></g>;
  };
  const titleBox = viewportTitleBox({ drawing, view, overlays, frame: { x: left, y: top, w: box.width, h: box.height }, toPaper: (p) => drawingToScreen(p, t, axis) }); const title = viewTitleLayout(titleBox, standard.type.viewTitle, content.drawingNumber, { text: titleText, marks: markBoxes, areaBottom: drawingArea.y + drawingArea.h, slot: { x: left, w: box.width } });
  const marks = viewportMarkShapes({ vp, view, drawing, drawingArea, north, locale: sheetLocale, ...(content.site ? { site: { drafts, toPaper: (p) => drawingToScreen(p, t, axis), labels: siteLabels } } : { title: { box: titleBox, layout: title, text: titleText, size: standard.type.viewTitle, marks: markBoxes } }) });
  return (
    <g data-viewport-id={vp.id} data-dxf-frame={dxfFrame} data-pens-pending={merged ? undefined : 'true'}>
      <clipPath id={clipId}><rect x={clip.x} y={clip.y} width={clip.width} height={clip.height} /></clipPath>
      <g clipPath={`url(#${clipId})`}>
        {underlays.map((u) => <image key={u.id} data-underlay-id={u.id} data-export-ignore-dxf="true" href={u.href} x={0} y={0} width={u.widthPx} height={u.heightPx} preserveAspectRatio="none" opacity={u.opacity} transform={matrixText(underlayMatrix(u, t, axis))} />)}
        {dxfUnderlays.map((u) => <g key={u.id} data-dxf-underlay-id={u.id} opacity={u.opacity}>{dxfUnderlayRuns(u).map((run, i) => <polyline key={i} data-dxf-layer={run.layer} fill="none" stroke={run.colour} strokeWidth={DXF_UNDERLAY_PEN_MM} points={run.points.map((p) => { const q = drawingToScreen(p, t, axis); return `${q.x},${q.y}`; }).join(' ')} />)}<DxfUnderlayTexts underlay={u} toScreen={(p) => drawingToScreen(p, t, axis)} /></g>)}
        {content.raster ? <image data-raster-px={`${content.raster.widthPx}x${content.raster.heightPx}`} href={content.raster.href} x={left} y={top} width={box.width} height={box.height} preserveAspectRatio="xMidYMid slice" /> : null}
        {room ? <clipPath id={`${clipId}-room`}><rect {...room} /></clipPath> : null}
        <g clipPath={room ? `url(#${clipId}-room)` : undefined}>
          {[...pens.filter(isFill).map(penPath), panes.length > 0 ? <OverlayPaths key="panes" overlays={panes} transform={t} axis={axis} /> : null, ...pens.filter((p) => !isFill(p)).map(penPath)]}
          {overlays.length > whole.length + panes.length ? <OverlayPaths overlays={overlays.filter((o) => !whole.includes(o) && o.fill === undefined)} transform={t} axis={axis} /> : null}
        </g>
        {content.site ? <SiteOverlay site={content.site} transform={t} axis={axis} scale={vp.scale} /> : null}<ChangeHighlightOf drawing={vp.keyPlanOf === undefined ? drawing : null} transform={t} axis={axis} />
        {highlight ? <KeyPlanHighlight rect={highlight} /> : null}{(keyPlan ? [] : drafts.filter((e) => !printsPastCrop(view, e))).map(draftNode)}
      </g>{keyPlan ? null : drafts.filter((e) => printsPastCrop(view, e)).map(draftNode) /* a detail's dimensions and level marks print past its crop */}
      {whole.length ? <OverlayPaths overlays={whole} transform={t} axis={axis} /> : null}
      {marks ? <ViewportMarks shapes={marks} /> : null}
      {selected ? (
        <rect x={left} y={top} width={box.width} height={box.height} fill="none" stroke="#2563eb"
          strokeWidth={0.4} strokeDasharray="3 2" data-export-ignore="true" />
      ) : null}
      {title.number ? <TitleNumber number={title.number} size={standard.type.viewTitle} /> : null}
      <text {...penTags('VIEWPORT-LABELS', 0.25)} xmlSpace="preserve" /* keeps the two spaces before the scale */ x={title.textX} y={title.baseline} fontSize={standard.type.viewTitle} fontFamily="ui-sans-serif, system-ui, sans-serif" fill="#000">
        {titleText}
      </text>
      {content.site ? <SiteBalance x={left} y={top + box.height + standard.type.viewTitle + 4} /> : null}
    </g>
  );
});

/** A road drawing placed on the sheet, centred on its viewport point. */
function CivilViewport({ vp, layout, selected }: { vp: SheetViewport; layout: CivilLayout; selected: boolean }) {
  const { width, height } = layout;
  return (
    <g data-viewport-id={vp.id}>
      <CivilDrawingGraphic layout={layout} x={vp.x - width / 2} y={vp.y - height / 2} />
      {selected ? (
        <rect x={vp.x - width / 2} y={vp.y - height / 2} width={width} height={height} fill="none" stroke="#2563eb"
          strokeWidth={0.4} strokeDasharray="3 2" data-export-ignore="true" />
      ) : null}
    </g>
  );
}

/**
 * A schedule placed on the sheet. One wrapped to its viewport's box (`layout.fit`, the joinery lists) is drawn at the box's top
 * left and clipped to it, so nothing of it lies outside what the viewport gives it; another is centred on the viewport point.
 */
function ScheduleViewport({ vp, layout, selected }: { vp: SheetViewport; layout: PlacedSchedule; selected: boolean }) {
  const clipId = useId();
  const box = layout.fit?.box ?? { x: vp.x - layout.width / 2, y: vp.y - layout.height / 2, w: layout.width, h: layout.height };
  return (
    <g data-viewport-id={vp.id} data-views-pending={layout.viewsPending}>
      {layout.fit ? <clipPath id={clipId}><rect x={box.x} y={box.y} width={box.w} height={box.h} /></clipPath> : null}
      <g clipPath={layout.fit ? `url(#${clipId})` : undefined}><ScheduleGraphic layout={layout} x={box.x} y={box.y} /><CellMarks layout={layout} scheduleId={vp.viewId} x={box.x} y={box.y} /></g>
      {selected ? (
        <rect x={box.x} y={box.y} width={box.w} height={box.h} fill="none" stroke="#2563eb"
          strokeWidth={0.4} strokeDasharray="3 2" data-export-ignore="true" />
      ) : null}
    </g>
  );
}

/** A legend placed on the sheet, centred on its viewport point. */
function LegendViewport({ vp, layout, selected }: { vp: SheetViewport; layout: LegendLayout; selected: boolean }) {
  const { width, height } = layout;
  return (
    <g data-viewport-id={vp.id}>
      <LegendGraphic layout={layout} x={vp.x - width / 2} y={vp.y - height / 2} />
      {selected ? (
        <rect x={vp.x - width / 2} y={vp.y - height / 2} width={width} height={height} fill="none" stroke="#2563eb"
          strokeWidth={0.4} strokeDasharray="3 2" data-export-ignore="true" />
      ) : null}
    </g>
  );
}

const PAPER: ViewTransform = { scale: 1, x: 0, y: 0 };

/** On a key plan, the box of the viewport it keys taken to its own paper (`siteplan/key-plan.ts`); else null. */
function keyedExtent(sheet: ProjectSheet, vp: SheetViewport, content: (vp: SheetViewport) => ViewportContent, own: ViewportContent): Rect | null {
  const keyed = vp.keyPlanOf ? (sheet.viewports ?? []).find((o) => o.id === vp.keyPlanOf) : undefined;
  const drawing = keyed ? content(keyed).drawing : null;
  if (!keyed || !drawing || !own.drawing) return null;
  const axis = AXIS_NAME[drawing.config.plane.axis];
  const box = viewportBox(keyed, drawing.bounds);
  const extent = viewportExtent({ x: keyed.x - box.width / 2, y: keyed.y - box.height / 2, width: box.width, height: box.height }, viewportTransform(keyed, drawing, axis), axis);
  return keyPlanHighlight(extent, viewportTransform(vp, own.drawing, AXIS_NAME[own.drawing.config.plane.axis]), axis);
}

/** The project's styles and layer groups, as drafting graphics need them. */
function useDraftingStandards() {
  const textStyles = useProjectStore((s) => s.textStyles);
  const dimStyles = useProjectStore((s) => s.dimStyles);
  const groups = useProjectStore((s) => s.layerGroups);
  const book = useMemo(() => ({ textStyles: textStyles ?? [], dimStyles: dimStyles ?? [] }), [textStyles, dimStyles]);
  return { book, groups: groups ?? [] };
}

/** A drafted line on paper with its layer's pen (weight and line type, millimetres). */
function PenPath({ layer, params, d, color, mark }: { layer: DraftLayer | undefined; params: DraftEntity['params']; d: string; color: string; mark?: { 'data-dxf-mark'?: string } }) {
  const lineTypes = useProjectStore((s) => s.lineTypes);
  // The layer's pen, and over it what the element sets itself; a colour the layer gives is the layer's (it is `color`), the element's own wins.
  const pen = entityPen(layer, params, lineTypes ?? []);
  const own = typeof params[overrideKey('color')] === 'string' && params[overrideKey('color')] !== '' ? pen.color : color;
  // A part of a mark carries the mark (`dxfMarkTag`): the DXF puts the mark's parts in one block, as the engine's does.
  return <path {...lineTags(layer, pen.own)} {...printOnly(layer)} {...mark} d={d} stroke={own} strokeWidth={pen.width} strokeDasharray={pen.dash.length ? pen.dash.join(' ') : undefined} fill="none" />;
}

/** What marks an element of a layer that does not print: the print and PDF export leave it out (`sheetSvgText`), the screen and the DXF keep it. */
export const printOnly = (layer: DraftLayer | undefined) => (layer?.print === false ? { 'data-print-ignore': 'true' } : {});

/** The sheet's own lines and annotations, on the paper. */
function SheetDrafts({ sheet, projectName, issueDate, entities, layers, extraPatterns }: { sheet: ProjectSheet; projectName: string; issueDate?: string; entities: readonly DraftEntity[]; layers: readonly DraftLayer[]; extraPatterns: readonly HatchPattern[] }) {
  const { book, groups } = useDraftingStandards();
  const lookup = useSheetParamLookup(sheet, projectName, issueDate);
  const colour = new Map(withReferenceLayer(layers).map((l) => [l.id, layerShows(l, groups, { view: sheet.hiddenLayers }) ? l.color : null]));
  const layerById = new Map(withReferenceLayer(layers).map((l) => [l.id, l]));
  return (
    <g>
      {entities.map((drafted) => {
        // A parametric text prints with its parameters filled in.
        const e = resolvedDraft(drafted, lookup);
        const color = colour.get(e.layerId);
        if (color === null) return null;
        return isGeometry(e.shape)
          ? <PenPath key={e.id} layer={layerById.get(e.layerId)} params={e.params} d={shapePath(e.shape, PAPER, 'down')} color={color ?? '#000'} />
          : <g key={e.id} {...layerTags(layerById.get(e.layerId), cadKindOf(e.shape))} {...printOnly(layerById.get(e.layerId))}><AnnotationGraphics shape={e.shape} color={color ?? '#000'} selected={false} transform={PAPER} axis="down" extraPatterns={extraPatterns} strokeScale={0.25} look={lookOf(book, e.params)} paperUnit={1} /></g>;
      })}
    </g>
  );
}

export const SheetPaper = forwardRef<SVGSVGElement, SheetPaperProps>(function SheetPaper(
  { sheet, projectName, content, layers, extraPatterns, selectedViewportId, pxPerMm, sheetDrafts = [], currentCloudsOnly = false, issueDate }, ref,
) {
  const { w, h } = paperOf(sheet);
  const revisions = useProjectStore((s) => s.revisions);
  const projectDrafts = useProjectStore((s) => s.drafts);
  const lookup = useSheetParamLookup(sheet, projectName, issueDate);
  const own = useMemo(() => sheetRevisions(sheet, { revisions, drafts: projectDrafts }), [sheet, revisions, projectDrafts]);
  const shows = useMemo(() => {
    if (!currentCloudsOnly) return null;
    const current = currentRevisionOf(sheet, { revisions, drafts: projectDrafts });
    return (d: DraftEntity) => printsAtCurrentRevision(d, current, { revisions });
  }, [currentCloudsOnly, sheet, revisions, projectDrafts]);
  const pen = useGraphicStandard().sheet.frame;
  const frame = frameRect({ w, h }, frameOf(sheet));
  const drawingArea = useMemo(() => drawingAreaIn({ w, h }, frameOf(sheet)), [w, h, sheet.frame]);
  return (
    <svg ref={ref} data-sheet-id={sheet.id} xmlns="http://www.w3.org/2000/svg" width={w * pxPerMm} height={h * pxPerMm} viewBox={`0 0 ${w} ${h}`} className="block bg-white shadow-lg">
      <rect data-export-ignore-dxf="true" x={0} y={0} width={w} height={h} fill="#fff" />
      <rect {...penTags('FRAME', pen)} x={frame.x} y={frame.y} width={frame.w} height={frame.h} fill="none" stroke="#000" strokeWidth={pen} />
      {(sheet.viewports ?? []).map((vp) => {
        const c0 = content(vp);
        const c = shows ? { ...c0, drafts: c0.drafts.filter(shows) } : c0;
        if (c.civil) return <CivilViewport key={vp.id} vp={vp} layout={c.civil} selected={vp.id === selectedViewportId} />;
        if (c.legend) return <LegendViewport key={vp.id} vp={vp} layout={c.legend} selected={vp.id === selectedViewportId} />;
        if (c.held) return <HeldPlans key={vp.id} label={c.held === 'label'} area={drawingArea} />;
        return c.schedule
          ? <ScheduleViewport key={vp.id} vp={vp} layout={c.schedule} selected={vp.id === selectedViewportId} />
          : <ViewportGraphic key={vp.id} sheetId={sheet.id} lookup={lookup} vp={vp} content={c} layers={layers} extraPatterns={extraPatterns} selected={vp.id === selectedViewportId} drawingArea={drawingArea} highlight={keyedExtent(sheet, vp, content, c)} />;
      })}
      <RevisionTable revisions={own} block={titleBlockRect({ w, h }, frameOf(sheet))} strip={frameOf(sheet).titleBlock === 'right'} />
      <g data-sheet-notes="" {...penTags('VIEWPORT-LABELS', 0.25)}>
        {sheetNoteLines(sheet).map((n, i) => <text key={i} x={n.at.x} y={n.at.y} fontSize={n.size} fontFamily="ui-sans-serif, system-ui, sans-serif" fill="#000">{n.text}</text>)}
      </g>
      <SheetStatusGraphic sheet={sheet} />
      <TitleBlockGraphic sheet={sheet} projectName={projectName} w={w} h={h} issueDate={issueDate} />
      <SheetDrafts sheet={sheet} projectName={projectName} issueDate={issueDate} entities={shows ? sheetDrafts.filter(shows) : sheetDrafts} layers={layers} extraPatterns={extraPatterns} />
    </svg>
  );
});
