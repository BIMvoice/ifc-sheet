/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * One sheet as DXF R2000, from the sheet layout (`sheet-graphic.ts`) instead of the app's rendered SVG: the same writer (`dxf-r2000.ts`),
 * the same layers for the same things and the same CAD layer standard (`layerAndPens`) as the app's `svgToDxf`, so `ifcsheet build --dxf`
 * and the app's DXF button name a layer alike (#619). The drawing's pens go on CUT / SEEN / HIDDEN / SYMBOLS / HATCH, the frame on FRAME,
 * the title block on TITLEBLOCK, view titles and notes on VIEWPORT-LABELS, the north arrows and scale bars on SITE-SYMBOLS, a colour scheme
 * on COLOUR, its legend on LEGEND. A drafted line, dimension, text or mark goes on its drafting layer's name, with that layer's pen, through the
 * same CAD layer standard (`SheetStroke.dxf`, `SheetText.dxf`: the tags the app's sheet puts on it).
 *
 * A cut face hatched with its material's pattern is one HATCH of that pattern, its definition in the file (`dxf-hatch-pattern.ts`), on paper and
 * in model units; the strokes that draw the pattern on the sheet are left out, and only those: a run of the same pen that no HATCH stands
 * for is written as a line. The sheet carries the faces only when it was made for a DXF (`DxfSheetOptions.hatchPatterns`); without them
 * the strokes are written, as before.
 *
 * Left out, as in the app: the cut faces' grey fills, a coloured surface (#499), the underlays (a picture). What carries no tags goes on SHEET.
 */

import type { Point2D } from '@ifc-lite/drawing-2d';
import type { CadLayerRule } from './cad-layers.js';
import type { CustomLineType } from './draft-look.js';
import { layerAndPens } from './dxf-cad-layers.js';
import { dxfCadRules, frameInUnits, insunitsOf, isModelUnits, modelPoint, type DxfLayerScheme, type DxfUnits, type ModelFrame, type ModelTags } from './dxf-export-options.js';
import { penTags, type DxfSubject, type DxfTags } from './dxf-pen-tags.js';
import { DxfR2000 } from './dxf-r2000.js';
import { FILL_HATCH } from './sheet-colours.js';
import type { Polyline, SheetGraphic, SheetPen, SheetText } from './sheet-graphic.js';
import { mapCurved } from './dxf-dimension-curved.js';
import { dimensionGroups, type DimensionGroup } from './sheet-dxf-dimensions.js';
import type { SheetStroke } from './sheet-stroke.js';
import { dxfMarkField, dxfMarkNames } from './dxf-mark.js';
import { DEFAULT_SHEET_WEIGHTS } from './title-block-standard.js';

/** The title block's block name, and its key in the writer. */
const TITLE_BLOCK = 'TITLEBLOCK';

/** The block a drafted mark's lines and texts go in (`dxfMarkOf`: a level, section or elevation mark), as the app's sheet tags it alike. */
const markBlock = (tags: DxfTags | undefined): string | undefined => tags?.['data-dxf-mark'];
/** What the writer reads besides the sheet: the project's CAD layer standard and its own line types; absent: the layers the sheet's roles name. */
export interface SheetDxfOptions {
  cadLayers?: readonly CadLayerRule[];
  lineTypes?: readonly CustomLineType[];
  /** Layers by pen (default) or by element, AIA-style (#831): the project's own CAD layer rules win over the element names. */
  layers?: DxfLayerScheme;
  /** `paper` (default): the sheet in millimetres. `model` / `model-mm`: each viewport's pens and annotation at their model coordinates in metres / millimetres (the sheet must be made with `modelFrames`); the frame, title block, notes and view titles are left out. */
  units?: DxfUnits;
  /** In model units, only this viewport's view (`sheetDxfFiles` writes one file per view); absent: every viewport. */
  viewId?: string;
}

const SYMBOL_PEN = 0.25;
const LABEL_PEN = 0.25;
const LEGEND_PEN = 0.18;
/** The app's text height for a font size: an SVG font size spans the line, a DXF text height the capitals. */
const TEXT_HEIGHT = 0.72;

/** A run that ends where it starts is a closed ring: written once round, not as a run with a doubled corner. */
const closes = (run: Polyline): boolean => run.length > 3 && run[0].x === run[run.length - 1].x && run[0].y === run[run.length - 1].y;

/** What the CAD layer standard reads of a pen: the class, `IsExternal`, curtain panel and name key the sheet tagged it with (`elementPens`). */
const subjectOf = (p: SheetPen): DxfSubject => ({ ...(p.ifcType ? { ifcType: p.ifcType } : {}), ...(p.external !== undefined ? { external: p.external } : {}), ...(p.curtainPanel ? { curtainPanel: true } : {}), ...(p.nameKey ? { nameKey: p.nameKey } : {}) });

/** One sheet as DXF R2000 text (windows-1252 bytes), paper millimetres with y up and the origin at the paper's bottom-left corner. */
export function sheetGraphicToDxf(sheet: SheetGraphic, options: SheetDxfOptions = {}): Uint8Array {
  const cad = dxfCadRules(options.cadLayers, options.layers ?? 'pen');
  const model = isModelUnits(options.units);
  const units = options.units ?? 'paper';
  // A working file's line-type patterns are defined at the first view's scale in its units, as the app writes them (`svgToDxf`);
  // a view at another scale gives its entities their own line-type scale (group code 48).
  const firstFrame = sheet.pens.find((p) => p.frame && (options.viewId === undefined || p.viewId === options.viewId))?.frame;
  const writer = new DxfR2000(model && firstFrame ? 1 / frameInUnits(firstFrame, units).s : 1);
  for (const l of options.lineTypes ?? []) writer.defineLineType(l.id, l.name, l.dash);
  const flip = (p: Point2D): Point2D => ({ x: p.x, y: sheet.paper.h - p.y });

  /** The layer and pens a role's thing goes on, resolved through the project's CAD layer standard as the app does (`svgToDxf`). */
  const pen = (role: string, width: number, colour = '#000000', dashed = false, subject: DxfSubject = {}, drafted?: DxfTags) => {
    const tags = drafted ?? penTags(role, width, dashed, colour, subject);
    const chosen = layerAndPens(cad, (name) => tags[`data-dxf-${name}` as keyof typeof tags], tags['data-dxf-layer'] ?? role, colour);
    return { layer: writer.layer(chosen.name, chosen.layer), own: chosen.own };
  };
  // A layer is declared only when something is written on it: an empty LEGEND or SITE-SYMBOLS is no layer of the sheet's.
  const runs = (list: readonly Polyline[], role: string, width: number, colour = '#000000', dashed = false, drafted?: DxfTags, subject: DxfSubject = {}, to: (p: Point2D) => Point2D = flip, arcs = false) => {
    if (list.length === 0) return;
    const { layer, own } = pen(role, width, colour, dashed, subject, drafted);
    for (const run of list) {
      if (arcs) {
        writer.arc(run.map(to), layer, own);
        continue;
      }
      const closed = closes(run);
      writer.polyline((closed ? run.slice(0, -1) : run).map(to), layer, own, closed);
    }
  };
  const symbolBase = new Map<string, Point2D>();
  /**
   * A drawing pen's runs, joined end to end (`DxfR2000.strokes`): a wall's outline is one polyline, not an entity per edge. A door's or
   * window's symbol is a block of its own with one INSERT (DXF audit item 7), its runs joined only with each other.
   */
  const penRuns = (p: SheetPen, subject: DxfSubject, to: (q: Point2D) => Point2D = flip) => {
    const { layer, own } = pen(p.layer, p.width, p.stroke ?? '#000000', !!p.dash, subject);
    const strokes = (list: readonly Polyline[], at: (q: Point2D) => Point2D) => writer.strokes(list.map((run) => ({ pts: (closes(run) ? run.slice(0, -1) : run).map(at), closed: closes(run) })), layer, own);
    if (!p.owners) return strokes(p.runs, to);
    const byOwner = new Map<string, Polyline[]>();
    p.runs.forEach((run, i) => byOwner.set(p.owners![i], [...(byOwner.get(p.owners![i]) ?? []), run]));
    for (const [id, list] of byOwner) {
      // A symbol per viewport: a door two views show is two blocks, each at its own place.
      const key = id;
      const base = symbolBase.get(key) ?? to(list[0][0]);
      symbolBase.set(key, base);
      writer.symbol(key, id.replace(/^\d+:/, ''), base, layer, own, () => strokes(list, (q) => { const t = to(q); return { x: t.x - base.x, y: t.y - base.y }; }));
    }
  };
  /**
   * A hatch pen's regions (`SheetPen.patterns`), each one HATCH of its pattern on the pen's layer, where the sheet's strokes lay the
   * pattern. Returns the pen with the runs no written HATCH stands for (`SheetPattern.strokes`): line work the pen holds besides, or the
   * strokes of a region that had nothing to write.
   */
  const patterned = (p: SheetPen, subject: DxfSubject, to: (q: Point2D) => Point2D = flip): SheetPen => {
    const { layer, own } = pen(p.layer, p.width, p.stroke ?? '#000000', false, subject);
    const drawn = new Uint8Array(p.runs.length);
    for (const h of p.patterns ?? []) {
      if (!writer.patternHatch(h.loops.map((l) => l.map(to)), h.pattern, { o: to(h.axes.o), x: to(h.axes.x), y: to(h.axes.y) }, layer, own)) continue;
      for (const r of [h.strokes, ...(h.joined ?? [])]) drawn.fill(1, r.from, r.from + r.count);
    }
    const kept = (_: unknown, i: number) => drawn[i] === 0;
    return { ...p, runs: p.runs.filter(kept), ...(p.owners ? { owners: p.owners.filter(kept) } : {}) };
  };
  /** A pen's line work: its runs, but those a HATCH of a pattern is written for. */
  const penLines = (p: SheetPen, subject: DxfSubject, to?: (q: Point2D) => Point2D): boolean => {
    if (p.stroke === null) return false;
    const rest = p.patterns?.length ? patterned(p, subject, to) : p;
    if (rest.runs.length > 0) penRuns(rest, subject, to);
    return rest.runs.length > 0 || rest !== p;
  };
  const solid = (loops: readonly Polyline[], role: string, width: number, colour: string, drafted?: DxfTags, to: (p: Point2D) => Point2D = flip, subject: DxfSubject = {}) => {
    if (loops.length === 0) return;
    const { layer, own } = pen(role, width, colour, false, subject, drafted);
    writer.hatch(loops.map((l) => (closes(l) ? l.slice(0, -1) : l).map(to)), layer, own);
  };

  /** A text on the paper, or, with a viewport's `frame`, at its place in the model and as high as it reads there at the sheet's scale. */
  const text = (t: SheetText, frame?: ModelFrame) => {
    const role = t.layer ?? 'SHEET';
    const { layer, own } = pen(role, role === 'VIEWPORT-LABELS' ? LABEL_PEN : LEGEND_PEN, t.colour ?? '#000000', false, {}, t.dxf);
    const at = frame ? modelPoint(frame, t.at) : flip(t.at), height = (t.size * TEXT_HEIGHT) / (frame?.s ?? 1);
    const options = { rotationDeg: t.angle ?? 0, align: t.align ?? 'left', pen: own, ...(t.face ? { face: { font: t.face.font, italic: t.face.italic } } : {}) } as const;
    // A mark's text (a level's figure, a section's letter) is an editable attribute of the mark's block; the title block's texts are in
    // its block (below), a field's value an editable attribute.
    const mark = markBlock(t.dxf);
    if (mark && !marks.has(mark)) marks.set(mark, layer);
    if (mark) writer.inBlock(mark, markName(mark), () => writer.attribute(mark, dxfMarkField(mark, t.dxf?.['data-dxf-field']), at, t.text, height, layer, options));
    else if (frame || t.layer !== 'TITLEBLOCK') writer.text(at, t.text, height, layer, options);
    else if (t.field) writer.attribute(TITLE_BLOCK, t.field, at, t.text, height, layer, options);
    else writer.inBlock(TITLE_BLOCK, TITLE_BLOCK, () => writer.text(at, t.text, height, layer, options));
  };
  /** A drafted or annotation stroke, on the paper or (`frame`) in the model. */
  const stroke = (s: SheetStroke, frame?: ModelFrame) => {
    const to = frame ? (q: Point2D) => modelPoint(frame, q) : flip;
    // A schedule's rules are on the schedule's layer, as on the app's sheet; any other stroke not drafted on a layer is the sheet's own.
    const role = s.layer ?? 'SHEET';
    const draw = () => (s.fill ? solid(s.runs, role, s.width, s.colour, s.dxf, to) : runs(s.runs, role, s.width, s.colour, !!s.dash, s.dxf, {}, to, !!s.arc));
    // A mark is a block of its own, placed once (below): a CAD user moves it as one and edits its text.
    const mark = markBlock(s.dxf);
    if (!mark) {
      draw();
      return;
    }
    if (!marks.has(mark)) marks.set(mark, pen(role, s.width, s.colour, false, {}, s.dxf).layer);
    writer.inBlock(mark, markName(mark), draw);
  };
  const marks = new Map<string, string>(), markName = dxfMarkNames();
  const placeMarks = () => { for (const [mark, layer] of marks) writer.insertBlock(mark, layer); };
  /** A whole dimension (linear, radius, diameter or angular) as a DIMENSION entity whose block draws it as the sheet does, its style's sizes in the file's units. */
  const dimension = (g: DimensionGroup, frame?: ModelFrame) => {
    const d = g.line.dimension, c = g.line.curved, unit = 1 / (frame?.s ?? 1);
    const to = frame ? (q: Point2D) => modelPoint(frame, q) : flip;
    const { layer, own } = pen('SHEET', g.line.width, g.line.colour, !!g.line.dash, {}, g.line.dxf);
    const draw = () => {
      for (const s of g.strokes) stroke(s, frame);
      text(g.figure, frame);
    };
    const textHeight = g.figure.size * TEXT_HEIGHT * unit, figure = to(g.figure.at);
    if (d) writer.dimension({ a: to(d.a), b: to(d.b), from: to(d.from), to: to(d.to), text: figure, aligned: d.aligned },
      { textHeight, arrowSize: d.arrowSize * unit, tick: d.tick, extGap: d.extGap * unit, extOver: d.extOver * unit, above: d.above }, g.figure.text, layer, own, draw);
    else if (c) writer.dimension({ ...mapCurved(c.shape, to), text: figure },
      { textHeight, arrowSize: c.arrowSize * unit, tick: c.tick, extGap: 0, extOver: 0, above: c.above }, g.figure.text, layer, own, draw);
  };

  if (model) {
    // A CAD working file: the viewports' drawings and their annotation, each at its model coordinates in metres or millimetres.
    for (const p of sheet.pens) {
      if (!p.frame || (options.viewId !== undefined && p.viewId !== options.viewId)) continue;
      const frame = frameInUnits(p.frame, units);
      writer.setEntityLineTypeScale((firstFrame?.s ?? p.frame.s) / p.frame.s);
      const to = (q: Point2D) => modelPoint(frame, q);
      const subject = subjectOf(p);
      if (penLines(p, subject, to)) continue;
      if (p.fill && p.regions.length > 0) solid(p.regions.flat(), p.layer, 0, p.fill, undefined, to);
    }
    // The view's annotation (its drafts, dimensions, tags, room labels, a DXF underlay's lines and texts), each at the place it marks and sized
    // to read at the sheet's scale: a 2.5 mm text on a 1:100 sheet is 0.25 m high. The view's title, scale bar and north arrow are the sheet's.
    const mine = <T extends ModelTags>(list: readonly T[]) => list.filter((x): x is T & { frame: ModelFrame } => x.frame !== undefined && (options.viewId === undefined || x.viewId === options.viewId));
    const strokes = mine(sheet.strokes ?? []), texts = mine(sheet.texts);
    // A whole dimension is a DIMENSION entity here too, measured in the file's units.
    const dims = dimensionGroups(strokes, texts);
    for (const s of strokes) {
      writer.setEntityLineTypeScale((firstFrame?.s ?? s.frame.s) / s.frame.s);
      const group = dims.byLine.get(s);
      if (group) dimension(group, frameInUnits(s.frame, units));
      else if (!dims.taken.has(s)) stroke(s, frameInUnits(s.frame, units));
    }
    for (const t of texts) if (!dims.taken.has(t)) text(t, frameInUnits(t.frame, units));
    placeMarks();
    return writer.bytes(`units: ${units === 'model-mm' ? 'millimetres' : 'metres'} (model 1:1), sheet ${sheet.number} ${sheet.name}`, insunitsOf(units));
  }

  // The frame is the first rectangle, the title block's box and rules follow it.
  runs(sheet.frame.slice(0, 1), 'FRAME', DEFAULT_SHEET_WEIGHTS.frame);
  // The title block is one block at the sheet's origin, each field's value an attribute a CAD user edits in place (sheet number, title,
  // scale, date), as the app's DXF writes it.
  writer.inBlock(TITLE_BLOCK, TITLE_BLOCK, () => runs(sheet.frame.slice(1), 'TITLEBLOCK', DEFAULT_SHEET_WEIGHTS.titleDivider));
  for (const fill of sheet.fills.filter((f) => !f.surface)) {
    solid(fill.loops, 'COLOUR', 0, fill.colour, undefined, flip, fill.ifcType ? { ifcType: fill.ifcType } : {});
    if (fill.hatch) runs(fill.hatch.strokes, 'HATCH', fill.hatch.width, FILL_HATCH.ink);
  }
  // A pen's strokes, and a fill pen's regions (the cut faces' poché) as a solid hatch on the pen's own layer, as the model-units branch above
  // and the app's DXF (`data-dxf-fill="solid"`) write them: FILL by pen, the element's layer by element (`penGroups` splits fills by subject).
  for (const p of sheet.pens) {
    const subject = subjectOf(p);
    if (penLines(p, subject)) continue;
    if (p.fill && p.regions.length > 0) solid(p.regions.flat(), p.layer, 0, p.fill, undefined, flip, subject);
  }
  runs(sheet.marks, 'LEGEND', LEGEND_PEN);
  // A whole dimension is one DIMENSION entity, its lines, ticks and figure in its block (`dimensionGroups`); the rest is loose.
  const dims = dimensionGroups(sheet.strokes ?? [], sheet.texts);
  for (const s of sheet.strokes ?? []) {
    const group = dims.byLine.get(s);
    if (group) dimension(group);
    else if (!dims.taken.has(s)) stroke(s);
  }
  runs(sheet.symbols.strokes, 'SITE-SYMBOLS', SYMBOL_PEN);
  solid(sheet.symbols.solids, 'SITE-SYMBOLS', SYMBOL_PEN, '#000000');
  runs(sheet.symbols.solids, 'SITE-SYMBOLS', SYMBOL_PEN);

  for (const t of sheet.texts) if (!dims.taken.has(t)) text(t);
  writer.insertBlock(TITLE_BLOCK, pen('TITLEBLOCK', DEFAULT_SHEET_WEIGHTS.titleDivider).layer);
  placeMarks();
  return writer.bytes(`units: millimetres (paper), sheet ${sheet.number} ${sheet.name}`);
}

