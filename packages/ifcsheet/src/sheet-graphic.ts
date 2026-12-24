/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A sheet laid out as plain shapes on its paper, millimetres from the top-left
 * corner: the frame line and the title block (`sheet-frame.ts`), each
 * viewport's drawing at its scale, each drawing's title under it. The PDF and
 * DXF writers draw from this one layout, so they cannot disagree.
 *
 * Headless. Each viewport's faces and lines carry the pens the web app's sheet
 * gives them (`pens`): styled by the view's one styler (`view-style.ts`) and
 * grouped by `penGroups`, as the app's `viewport-pens.ts` does, so the same
 * view has the same colours, weights, dashes and fills in the app and here.
 * The web app draws its sheets as SVG through React (`components/viewer/sheets/`),
 * with hatches, symbols and annotation on top; this
 * layout carries the geometry and pens of the same sheet and the title block
 * the app prints (its layout, the fields the model fills, the revision, the logo). Moving the
 * app's hatches and symbols here is a follow-up.
 */

import { withoutOverheadInCutFaces, type Drawing2D, type Point2D } from '@ifc-lite/drawing-2d';
import { resolvedTextDrafts } from './draft-text-params.js';
import { sheetLookup } from './title-block-print.js';
import { layoutContourLabels, type ContourText } from './contour-labels.js';
import { clipPolygon, clipPolyline } from './clip.js';
import { activeColourScheme, shownRooms, type SchemeResult } from './colour-fills.js';
import { parsePat } from './hatch.js';
import { schemeLegend, viewportFills, viewportSurfaceFills, type SheetFill } from './sheet-colours.js';
import type { SurfaceFill } from './surface-fills.js';
import type { ProjectDocument, ProjectSheet } from './document.js';
import type { ModelExtent } from './drawing-set.js';
import { drawingAreaIn, frameOf, frameRect, titleBlockRect, type Rect } from './sheet-frame.js';
export { printableLogo } from './sheet-title-block.js';
import { titleBlock } from './sheet-title-block.js';
import { DEFAULT_SHEET_TYPE } from './title-block-standard.js';
import { resolveViewGraphics } from './view-templates.js';
import { elementPens, inModel, type DxfPenTags, type DxfSheetOptions, type ModelTags } from './dxf-export-options.js';
import { coverLinesOf, penGroups, penOrder, type PenLayer } from './drawing-pens.js';
import { atDetailLevel, resolveDetailLevel } from './detail-level.js';
import { PEN_TABLE, viewStyler, type PenTable, type ViewStyleInputs } from './view-style.js';
import { paperOf } from './viewport-fit.js';
import { sheetOwnMarks } from './sheet-status.js';
import { crossRefAnnotations } from './sheet-cross-refs.js';
import type { DxfTags } from './dxf-pen-tags.js';
import { viewportAnnotations, type SheetAnnotations, type SheetStroke } from './sheet-annotations.js';
import type { SheetRef } from './sheet-stroke.js';
import { placedListSchedule, scheduleGraphics, statedScale, type SheetSchedules } from './sheet-schedules.js';
import { panesOnSheet } from './pane-sheet.js';
import { panePaintOf } from './pane-paint.js';
import { withoutHiddenOnShapes } from './line-overlap.js';
import { openingSheetPens, solidSymbolShapes, symbolOverhangs, symbolsClipped, withoutOpeningBodies } from './plan-openings.js';
import type { OpeningSymbol } from './opening-symbols.js';
import { materialDrawing, materialFaces, type MaterialResolver } from './material-drawing.js';
import { likeCutKey } from './cut-join-drawing.js';
import { joinedMaterialFaces, materialPens } from './sheet-material-pens.js';
import type { Obstacle } from './free-spot.js';
import { siteMarks, siteObstacles } from './site-marks.js';
import { markArea, markBox, northDegrees, viewportMarkFlags, viewportMarks, titleScaleBar } from './viewport-marks.js';
import type { PlanDirection } from './true-north.js';
import type { SheetLocale } from './units-and-numbers.js';
import { printedUnderlays, underlayMatrix, type UnderlayMatrix } from './underlay.js';
import { printedPaperBoxes, type PaperBox } from './title-clear.js';
import { paperSigns, placer, viewportRoom } from './viewport-room.js';
import { stripHeight, viewTitleSheet, viewTitleText } from './view-title.js';
import { drawnPaperBox } from './view-drawn-box.js';
import { atBelowGround, resolveBelowGround } from './below-ground.js';
import { windowFrames, withoutHiddenInWindows } from './window-hidden.js';
import { drawingNumbers } from './cross-ref/reference.js';
import { dxfSheetStrokes, dxfSheetTexts } from './dxf-underlay-sheet.js';

export type Polyline = readonly Point2D[];

export interface SheetText extends ModelTags {
  at: Point2D;
  text: string;
  /** Text height, paper mm. */
  size: number;
  align?: 'left' | 'center' | 'right';
  /** Degrees counter-clockwise about `at` (a title block strip reads upward); absent is level. */
  angle?: number;
  /** Set in bold (a schedule's title, header and totals). */
  bold?: true;
  /** A face other than the sheet's Inter, with its italic (the project's "Tables" text style); absent: Inter. */
  face?: { font: 'sans' | 'serif' | 'mono'; italic: boolean };
  /** CSS colour (a drafted text's style colour or its layer's); absent: black. */
  colour?: string;
  /** The DXF layer the app's sheet puts this text on (`TITLEBLOCK`, `VIEWPORT-LABELS`, `SITE-SYMBOLS`, `SCHEDULE`); absent: the sheet's own (#619). */
  layer?: 'TITLEBLOCK' | 'VIEWPORT-LABELS' | 'SITE-SYMBOLS' | 'SCHEDULE';
  /** A drafted text's drafting layer, as the app's sheet tags it (`layerTags`); it wins over `layer` and names the DXF layer (#619). */
  dxf?: DxfTags;
  /** The title block field this line shows (`titleBlockField`): the DXF writes it as an editable attribute of the title block's block. */
  field?: string;
  /** The drafted entity this text belongs to (`SheetRef`, read by the drawing check); absent for the sheet's own texts. */
  ref?: SheetRef;
}

const onLayer = (texts: readonly SheetText[], layer: NonNullable<SheetText['layer']>): SheetText[] => texts.map((t) => ({ ...t, layer }));

/** One pen of a viewport's drawing on the paper: a fill (its regions, each an outer loop and holes filled even-odd) or a stroke (its runs). */
export interface SheetPen extends DxfPenTags {
  layer: PenLayer;
  stroke: string | null;
  /** Paper mm, 0 for a fill; `dash` paper mm, absent: solid. */
  width: number;
  fill: string | null;
  dash?: readonly number[];
  /** A stroke's runs, clipped to the viewport. */
  runs: Polyline[];
  /** A door or window symbol pen's: the symbol each run draws, `<viewport>:<block name>` (`2:IfcDoor-12`), parallel to `runs`. */ owners?: string[];
  /** A fill's regions, clipped to the viewport; each loop ends where it starts. */
  regions: Polyline[][];
}

/** An image on the paper, fitted whole and centred in `box` (paper mm): the title block's logo. */
export interface SheetImage {
  /** A PNG or JPEG data URL. */
  src: string;
  box: Rect;
  /** Degrees counter-clockwise: 90 for a logo in a strip down the frame's side, which reads upward; absent is level. */
  angle?: 90;
}

/** A picture laid under a view that this sheet prints (#457): drawn under the viewport's linework, clipped to its box. */
export interface SheetUnderlay {
  viewId: string;
  /** A PNG or JPEG data URL. */
  src: string;
  widthPx: number;
  heightPx: number;
  /** Pixels to paper mm, as the SVG `matrix` the app's sheet gives the same `<image>` (`underlayMatrix`). */
  matrix: UnderlayMatrix;
  opacity: number;
  /** The viewport's box, paper mm. */
  clip: Rect;
}

export interface SheetGraphic {
  sheetId: string;
  number: string;
  name: string;
  /** Paper width and height, mm. */
  paper: { w: number; h: number };
  /** The frame line, the title block's box and its rule; each rectangle ends where it starts. */
  frame: Polyline[];
  /** The regions a view's colour scheme fills (#92), under every line: its rooms and elements, and the swatches of its legend. */
  fills: SheetFill[];
  /** The outlines of cut faces, clipped to their viewport; a ring wholly inside ends where it starts. */
  cut: Polyline[];
  /** Every other visible line of the drawings, clipped to their viewport. */
  lines: Polyline[];
  /** What the PDF and DXF draw of the viewports' drawings: their faces and lines by pen, as the app's sheet pens them, in paint order. */
  pens: SheetPen[];
  /**
   * The north arrows and scale bars of the viewports that show them (`viewport-marks.ts`): `strokes` are open runs, `solids` closed rings
   * to fill. Their figures and the arrow's N are in `texts`. The DXF writes both on the `SITE-SYMBOLS` layer, as the app's sheet does.
   */
  symbols: { strokes: Polyline[]; solids: Polyline[] };
  /** The sheet's own marks drawn with a plain pen: a colour legend's frame and swatch outlines. */
  marks: Polyline[];
  /** What a project drew on the sheet with its own pens (#479): the views' drafts and dimensions, the placed schedules' rules; absent: none. */
  strokes?: SheetStroke[];
  texts: SheetText[];
  /** The images the sheet carries: the title block's logo. */
  images: SheetImage[];
  /** The underlays this sheet prints, beneath the drawings (#457). */
  underlays: SheetUnderlay[];
  /** The box each viewport's drawing is clipped to, paper mm: the room the layout made for it. */
  viewports: { viewId: string; box: Rect }[];
}

/** A rectangle as a closed run of points (the first repeated last), so it reads whole in an open-polyline layer. */
const rect = (r: { x: number; y: number; w: number; h: number }): Polyline => [{ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y }, { x: r.x + r.w, y: r.y + r.h }, { x: r.x, y: r.y + r.h }, { x: r.x, y: r.y }];

/** A contour label as sheet text: centred on `at` (the baseline moved down by a third of the height, along the text's own down), turned to follow the contour (the sheet's angle runs counter-clockwise). */
function contourSheetText(label: ContourText, at: Point2D): SheetText {
  const rad = (label.angle * Math.PI) / 180, drop = label.size / 3;
  return { at: { x: at.x - Math.sin(rad) * drop, y: at.y + Math.cos(rad) * drop }, text: label.text, size: label.size, align: 'center', ...(label.angle === 0 ? {} : { angle: -label.angle }) };
}

const closeRing = (pts: Point2D[]): Point2D[] => (pts.length > 2 ? [...pts, pts[0]] : pts);

/**
 * `sheet` as shapes on its paper, its drawings taken from `drawings` (by view
 * id); a view without one keeps its title only. With `extent` (the one the set
 * was laid out on), each drawing is clipped to the box the layout made for its
 * view, so a drawing larger than the building (the site around it) cannot run
 * into its neighbour; without it, to the drawing's own extent.
 */
export function sheetGraphic(
  sheet: ProjectSheet, doc: ProjectDocument, drawings: ReadonlyMap<string, Drawing2D>, extent?: ModelExtent | null, schemes: ReadonlyMap<string, SchemeResult> = new Map(),
  globalIdOf?: (entityId: number) => string | undefined,
  /** An element's properties, for a preset's property rules (`view-style.ts`). */
  propertiesOf?: ViewStyleInputs['propertiesOf'],
  pens: PenTable = PEN_TABLE,
  /** The IfcMaterial a cut band is, for a template's material rules (#31). */
  materialOf?: ViewStyleInputs['materialOf'],
  /** The project's title block fields as the model fills them (`projectTitleFields`); absent: the document's typed values. */
  projectFields?: Record<string, string>,
  /** The language the title block's dates are written in (`formatTitleBlockDate`); absent: as stored. */
  language?: string,
  /** The model's true north (`trueNorthOf`) and the language and number setting the scale bar's figures are written in. */
  marks: { north: PlanDirection | null; locale: SheetLocale } = { north: null, locale: 'en' },
  /** A saved project's drafts and placed schedules (#479); absent: the sheet carries its views only. */
  project?: { annotations?: SheetAnnotations; schedules?: SheetSchedules },
  /** The coloured surfaces of the elevations and sections that ask for them (#499), by view id: `sheetGraphics` makes them from the meshes. */
  surfaces: ReadonlyMap<string, readonly SurfaceFill[]> = new Map(),
  /** The door and window symbols of the views, by view id (`planOpeningSymbols`, `viewOpeningSymbols`): a plan listed here draws them in place of its doors' and windows' cut and lines, an elevation or section over its drawing, as the app does. Absent: the bodies are drawn. */
  openings: ReadonlyMap<string, readonly OpeningSymbol[]> = new Map(),
  /** How the model names a cut band's IfcMaterial (`materialResolver`): its bands are filled and hatched by material, as the app's sheets do (#645). Absent: the plain cut. */
  materials?: MaterialResolver,
  dxf: DxfSheetOptions = {}, // What a DXF of this sheet needs besides the shapes (#831); absent: the sheet as ever.
): SheetGraphic {
  const paper = paperOf(sheet);
  const out: SheetGraphic = { sheetId: sheet.id, number: sheet.number, name: sheet.name, paper, frame: [rect(frameRect(paper, frameOf(sheet)))], fills: [], cut: [], lines: [], pens: [], symbols: { strokes: [], solids: [] }, marks: [], texts: [], images: [], underlays: [], viewports: [] };
  const vps = sheet.viewports ?? [];
  /** The drawing number of each view's viewport, in reading order unless the viewport has its own (`drawingNumbers`): what a section or elevation mark names. */
  const numbers = drawingNumbers(sheet, new Set(doc.views.map((v) => v.id)));
  const strokes: SheetStroke[] = [];
  // A note names the project's text values, `{Name}` (#832): the sheet's own lookup fills them, as the title block's.
  const noted = project?.annotations ? { ...project.annotations, drafts: resolvedTextDrafts(project.annotations.drafts, sheetLookup(sheet, doc, statedScale(sheet, doc.views, project?.schedules, language), projectFields, language)) } : undefined;
  // The project's own hatch patterns (`.pat` text) beside the built-in ones, for a colour scheme's hatches (#493).
  const patterns = parsePat(doc.hatchPatterns ?? '').patterns;
  const drawingArea = drawingAreaIn(paper, frameOf(sheet));
  const drawMarks = (area: Rect, scale: number, arrowDegrees: number | null, bar: boolean): void => {
    const shapes = viewportMarks({ area, scale, arrowDegrees, bar, locale: marks.locale });
    out.symbols.strokes.push(...shapes.strokes);
    out.symbols.solids.push(...shapes.solids);
    out.texts.push(...onLayer(shapes.texts, 'SITE-SYMBOLS'));
  };
  /** A site plan's marks, placed once every viewport on the sheet is known (`siteMarks`; `own`: its index in `out.viewports`). */
  /** Where each viewport's title ends (paper mm, by index in `out.viewports`): the legends and site marks keep off it, wherever the drop put it. */
  const titleBottoms = new Map<number, number>();
  /** What each viewport's drafts fill (paper mm): the legends keep off it. */
  const annotated: Rect[] = [];
  const siteJobs: { box: Rect; own: number; scale: number; arrowDegrees: number | null; bar: boolean; obstacles: Obstacle[] }[] = [];
  for (const vp of vps) {
    // A schedule placed here instead of a view: laid out and placed as the app's sheet does (`sheet-schedules.ts`).
    const schedule = project?.schedules ? placedListSchedule(sheet, doc.sheets, vp, project.schedules) : null;
    if (schedule) {
      const g = scheduleGraphics(schedule, vp, project?.schedules?.face);
      strokes.push(...g.strokes);
      out.texts.push(...g.texts);
      out.viewports.push({ viewId: vp.viewId, box: g.box });
      continue;
    }
    const view = doc.views.find((v) => v.id === vp.viewId), made = drawings.get(vp.viewId);
    const graphics = resolveViewGraphics(view, doc.viewTemplates);
    // The detail level (#444): the viewport's scale decides it unless the view's graphics (or its template's) name one; the app's sheets call the same function.
    const detail = resolveDetailLevel(graphics, vp.scale);
    const symbols = openings.get(vp.viewId), overhangs: PaperBox[] = [], symbolRuns: Polyline[] = [];
    // What lies below an elevation's ground line is drawn as the view says (#557): its outline by default, as the app's views draw it.
    const detailed = made && withoutHiddenOnShapes(atBelowGround(atDetailLevel(made, detail), resolveBelowGround(graphics)), symbols ? solidSymbolShapes(symbols, detail) : []); // no hidden line under a symbol's solid one
    // A plan draws its doors and windows from their symbols, not their cut (a roof plan keeps them: its skylights have no symbol).
    const plain = detailed && symbols && view?.kind === 'plan' && view.discipline !== 'roof' ? withoutHiddenInWindows(withoutOpeningBodies(detailed), windowFrames(symbols)) : detailed; // and no hidden line through a window (`window-hidden.ts`)
    // The major contours' height labels (#182): the contour lines are broken under each, and the figures printed below.
    const contoured = plain ? layoutContourLabels(plain, vp.scale, marks.locale) : null;
    const drawing = contoured ? contoured.drawing : plain;
    // Where the drawing goes, the room that cuts it, and the view's drafts as they print (`viewport-room.ts`).
    const { box, at, noted: drafted, notedBox } = viewportRoom(vp, view, drawing, extent, noted);
    if (box) out.viewports.push({ viewId: vp.viewId, box });
    // With `modelFrames`, where this viewport's drawing stands in the model: its pens and its annotation carry it to a working file per view.
    const own: ModelTags | null = dxf.modelFrames && at ? { frame: { ...at({ x: 0, y: 0 }), s: 1000 / vp.scale }, viewId: vp.viewId } : null;
    if (drawing && box && at) {
      // The pictures this sheet prints under the view: the app's transform (`underlayMatrix`) through this viewport's `placer`. Not on a key plan.
      if (vp.keyPlanOf === undefined) {
        for (const u of printedUnderlays(doc.underlays, vp.viewId, sheet.id)) out.underlays.push({ viewId: vp.viewId, src: u.href, widthPx: u.widthPx, heightPx: u.heightPx, matrix: underlayMatrix(u, at), opacity: u.opacity, clip: box });
        // The DXF linework under the view (#547): its layers that are on, clipped to the box.
        strokes.push(...inModel(own, dxfSheetStrokes(doc.dxfUnderlays, vp.viewId, sheet.id, at, box)));
        out.texts.push(...inModel(own, dxfSheetTexts(doc.dxfUnderlays, vp.viewId, sheet.id, at, box)));
      }
      // The rooms the view hides keep neither colour nor pattern, as in the app's sheets (`shownRooms`).
      const scheme = shownRooms(schemes.get(vp.viewId), graphics, globalIdOf) ?? undefined;
      const surface = surfaces.get(vp.viewId);
      // One by one: a large model's faces are hundreds of thousands, more than a spread can pass to `push`.
      if (surface) for (const fill of viewportSurfaceFills(surface, at, box)) out.fills.push(fill);
      if (scheme) out.fills.push(...viewportFills(drawing, scheme, at, box, patterns, pens.materialHatch.hairline));
      // The panes of the windows the view paints (#980), over the surfaces and under the linework.
      const panes = panesOnSheet(symbols ?? [], panePaintOf(graphics), patterns, at, box, pens.pens.hatch);
      out.fills.push(...panes.fills);
      // How the view draws (its template's graphics, then its own, `resolveViewGraphics`; its single elements and lines, `element-graphics.ts`; its preset's
      // rules), through the one styler the app's sheets use: what it hides is not on the sheet, and the rest carries the app's pens. Elements are known by
      // GlobalId (`globalIdOf`), never by the express id the drawing carries.
      const styler = viewStyler({ graphics, pens, globalIdOf, propertiesOf, materialOf });
      // The cut by its building materials (`material-drawing.ts`), through the one function the app's sheets call: the bands filled, the lines inside one material gone.
      // Then like cut faces joined where they meet (#349), as the app's `styledDrawing` joins them: alike by material and by how this view draws them.
      const painted = scheme?.elementColours;
      // A plan's overhead lines are not drawn inside a cut face this view shows (`withoutOverheadInCutFaces`), as in the app's `styledDrawing`.
      const lines = drawing.config.plane.axis === 'y' ? withoutOverheadInCutFaces(drawing.lines, drawing.cutPolygons.filter((p) => styler.face(p).visible)) : drawing.lines;
      const seen = lines === drawing.lines ? drawing : { ...drawing, lines };
      const element = elementPens(dxf, propertiesOf), faces = joinedMaterialFaces(materials ? materialFaces(seen, materialDrawing(seen, materials)) : { cutPolygons: seen.cutPolygons, lines: seen.lines, hatches: [], membranes: [] }, (p) => {
        // A face a colour scheme paints joins faces of its colour only, as the app's do (`withScheme` marks them `schemeColour`).
        const colour = painted?.get(p.entityId);
        const k = likeCutKey(colour ? { ...p, schemeColour: colour } : p, materials?.nameOf?.(p));
        const s = k === null ? null : styler.face(p);
        return s?.visible ? `${k}|${s.fill}|${s.stroke}|${s.weight}` : null;
      }, dxf.hatchPatterns, element.split);
      for (const polygon of faces.cutPolygons.filter((p) => styler.face(p).visible)) {
        for (const ring of [polygon.polygon.outer, ...polygon.polygon.holes]) out.cut.push(...clipPolyline(closeRing(ring.map(at)), box));
      }
      for (const line of faces.lines) {
        if (line.visibility === 'hidden' || !styler.line(line).visible) continue;
        out.lines.push(...clipPolyline([at(line.line.start), at(line.line.end)], box));
      }
      // A face a colour scheme paints is in `fills` already (`viewportFills`), under the linework.
      const firstPen = out.pens.length;
      for (const g of penGroups(faces.cutPolygons.filter((p) => !painted?.has(p.entityId)), faces.lines, styler, element.split)) {
        const regions = g.faces.map((p) => [p.polygon.outer, ...p.polygon.holes].map((l) => clipPolygon(l.map(at), box)).filter((l) => l.length >= 3).map(closeRing)).filter((r) => r.length > 0);
        const runs = g.lines.flatMap((l) => clipPolyline([at(l.line.start), at(l.line.end)], box));
        if (regions.length || runs.length) out.pens.push({ layer: g.layer, stroke: g.stroke, width: g.width, fill: g.fill, ...(g.dash ? { dash: g.dash.split(' ').map(Number) } : {}), runs, regions, ...element.tags(g.lines[0] ?? g.faces[0]) });
      }
      out.pens.push(...materialPens(faces, styler, at, box, pens, patterns, dxf.hatchPatterns, element), ...panes.pens);
      for (const p of symbols ? openingSheetPens(symbols, detail, pens, at, symbolsClipped(view) ? box : null, dxf.byElement, coverLinesOf(faces.lines, styler)).filter((q) => q.runs.length > 0) : []) { out.pens.push({ ...p, ...(p.owners ? { owners: p.owners.map((o) => `${out.viewports.length}:${o}`) } : {}) }); symbolRuns.push(...p.runs); overhangs.push(...symbolOverhangs(p.runs, box)); } // A plan's whole, the title clear of them (#831).
      if (own) for (const p of out.pens.slice(firstPen)) Object.assign(p, own);
      for (const label of contoured?.texts ?? []) {
        const p = at(label.at);
        if (p.x >= box.x && p.x <= box.x + box.w && p.y >= box.y && p.y <= box.y + box.h) out.texts.push(...inModel(own, [contourSheetText(label, p)]));
      }
    }
    // The view's drafts and dimensions, by the sheet's own transform (`placer`) and layout (`sheet-annotations.ts`).
    // The section references and elevation marks are made here from the sheets (`cross-ref/`), as the app's sheet makes them: never stored.
    const markBoxes: PaperBox[] = [...overhangs];
    const crossRefs = drawing && made ? crossRefAnnotations(project?.annotations, { doc, vp, drawing: made, symbols, locale: marks.locale, extent }) : null;
    if (drawing && at) {
      const { plane } = drawing.config;
      const referred = crossRefs ? viewportAnnotations({ view, vp, at, frame: paperSigns(plane.axis), box: drawingArea, plane }, crossRefs) : null;
      // The marks first, the person's drafts over them, as the app's sheet draws them (`withCrossReferences`).
      for (const printed of [referred, drafted]) {
        if (!printed) continue;
        strokes.push(...inModel(own, printed.strokes));
        out.texts.push(...inModel(own, printed.texts));
        // The title stands under the annotation below the drawing, not across it.
        markBoxes.push(...printedPaperBoxes(printed));
      }
      if (notedBox) annotated.push({ x: notedBox.x0, y: notedBox.y0, w: notedBox.x1 - notedBox.x0, h: notedBox.y1 - notedBox.y0 });
    }
    const flags = viewportMarkFlags(vp, view);
    const marksBox = box && drawing ? markBox(vp, box) : null;
    // A site plan's marks go in a free spot clear of its plot and footprint, or beside its box (`siteMarks`), placed after the loop; any other view's go in its corners.
    const site = view?.kind === 'plan' && view.site === true;
    if (drawing && marksBox && (flags.northArrow || flags.scaleBar)) {
      const north = flags.northArrow ? northDegrees(drawing.config.plane, marks.north) : null;
      if (site) {
        const toPaper = at ?? placer(drawing, vp);
        const obstacles = siteObstacles({ polygons: drawing.cutPolygons, drafts: project?.annotations?.drafts ?? [], viewId: vp.viewId, toPaper, locale: marks.locale });
        siteJobs.push({ box: marksBox, own: out.viewports.length - 1, scale: vp.scale, arrowDegrees: north, bar: flags.scaleBar, obstacles });
      } else {
        const inside = markArea(marksBox, drawingArea);
        if (inside) {
          if (north !== null) drawMarks(inside, vp.scale, north, false);
        }
      }
    }
    if (view) {
      const text = viewTitleText(view.name, vp.scale);
      // The title under the drawing's box (and under the marks that stand there) with the drawing's number in a ring at its start, as the app's sheet places it (`viewTitleLayout`).
      // It stands under what is drawn, left with it, not at the corner of the room the layout made for the drawing (`drawnPaperBox`).
      const drawn = drawing && at && box ? drawnPaperBox(drawing, at, box, symbolRuns) : null;
      const title = box ? viewTitleSheet(drawn ?? box, DEFAULT_SHEET_TYPE.viewTitle, text, numbers.get(vp.id), markBoxes, drawingArea.y + drawingArea.h, box) : null;
      // The scale bar on the title's line, or under it, never over the drawing (`titleScaleBar`); a site plan's is placed with its arrow below.
      const scaleBar = title && box && drawing && flags.scaleBar && !site ? titleScaleBar({ box: drawn ?? box, title: title.layout, text, size: DEFAULT_SHEET_TYPE.viewTitle, scale: vp.scale, locale: marks.locale, marks: markBoxes }) : null;
      if (scaleBar) { out.symbols.strokes.push(...scaleBar.shapes.strokes); out.symbols.solids.push(...scaleBar.shapes.solids); out.texts.push(...onLayer(scaleBar.shapes.texts, 'SITE-SYMBOLS')); }
      if (title && box) { strokes.push(...title.strokes); out.texts.push(...title.texts); titleBottoms.set(out.viewports.length - 1, Math.max(title.bottom, scaleBar?.bottom ?? 0)); } else out.texts.push({ at: { x: vp.x, y: vp.y + 8 }, text, size: 3.5, align: 'center', layer: 'VIEWPORT-LABELS' });
    }
  }
  // The viewports, their titles and the title block are not free: the legends and a site plan's outside marks keep off them.
  const taken = out.viewports.map(({ box }, i) => ({ x: box.x, y: box.y, w: box.w, h: box.h + stripHeight(box, titleBottoms.get(i)) }));
  taken.push(titleBlockRect(paper, frameOf(sheet)));
  for (const m of siteJobs) {
    // Its own viewport's drawing box is the one it stands beside; its title strip under the box stays taken.
    const own = out.viewports[m.own].box;
    const others = [...taken.filter((_, i) => i !== m.own), { x: own.x, y: own.y + own.h, w: own.w, h: stripHeight(own, titleBottoms.get(m.own)) }];
    const shapes = siteMarks({ box: m.box, drawingArea, scale: m.scale, arrowDegrees: m.arrowDegrees, bar: m.bar, locale: marks.locale, obstacles: m.obstacles, taken: others });
    out.symbols.strokes.push(...shapes.strokes);
    out.symbols.solids.push(...shapes.solids);
    out.texts.push(...onLayer(shapes.texts, 'SITE-SYMBOLS'));
  }
  taken.push(...annotated);
  // The legend of each coloured view, in the free place of the drawing area nearest its bottom-right corner.
  for (const vp of vps) {
    const view = doc.views.find((v) => v.id === vp.viewId);
    const entries = shownRooms(schemes.get(vp.viewId), resolveViewGraphics(view, doc.viewTemplates), globalIdOf)?.entries;
    const scheme = activeColourScheme(view, doc.viewTemplates);
    const legend = entries && scheme ? schemeLegend(entries, scheme.property, drawingAreaIn(paper, frameOf(sheet)), taken, scheme.title, patterns, pens.materialHatch.hairline) : null;
    if (!legend) continue;
    taken.push(legend.box);
    out.fills.push(...legend.fills);
    out.marks.push(...legend.lines);
    out.texts.push(...legend.texts);
  }
  out.pens.sort((a, b) => penOrder(a, pens.pens.cut) - penOrder(b, pens.pens.cut));
  const block = titleBlock(sheet, doc, paper, statedScale(sheet, doc.views, project?.schedules, language), projectFields, language);
  out.frame.push(...block.frame);
  out.texts.push(...onLayer(block.texts, 'TITLEBLOCK'));
  const own = sheetOwnMarks(sheet, doc.sheetStatus); out.texts.push(...own.texts); strokes.push(...own.strokes); // Its notes, and the set's status beside the title block.
  out.images.push(...block.images);
  if (strokes.length) out.strokes = strokes;
  return out;
}
