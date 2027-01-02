/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The drafts of a view as its viewport prints them on the paper (#479): drafted lines with their layer's pen, dimensions (their
 * extension and dimension lines, ticks and figure) and texts. Each is laid out by the code the app's sheet draws it with: the
 * dimension by `linearLayout` and `arrowMark`, its figure by `formatDimension` in the entity's resolved style (`lookOf`), its size
 * by the viewport's scale (`annotationAtFactor`), its place by the viewport's `placer`, which is the sheet's own transform
 * (`placement-parity.test.ts`). A layer the view or viewport hides is left off, as on the sheet.
 *
 * Drawn with them (`sheet-marks.ts`): level marks, leaders, radial and angular dimensions, grid axes, hatches, and circles and arcs.
 *
 * Symbols are drawn too (`sheet-symbols.ts`), from the built-in library and the project's own, with the scale of the viewport and the
 * north and coordinates of the model (`site-frame.ts`): a coordinate point on a model with a map conversion prints Easting and
 * Northing, on one without it the local X and Y.
 *
 * A text's frame and leader are drawn (`sheet-text-frame.ts`), and a dimension figure moved off its line carries its leader
 * (`dimension-figure.ts`). The frame is measured with the width table, the app with the browser's font where it has one.
 */

import type { Point2D, SectionPlaneConfig } from '@ifc-lite/drawing-2d';
import type { ProjectView, SheetViewport } from './document.js';
import { clipPolyline, pointInBox } from './clip.js';
import { cadKindOf, layerTags, lineTags, type DxfTags } from './dxf-pen-tags.js';
import { dimLayoutOptions, dimensionLayout, layoutRuns } from './dimension-figure.js';
import { sheetDimension } from './sheet-dimension.js';
import { sheetCurved } from './sheet-dimension-curved.js';
import { entityPen, layerPrints, layerShows, lookOf, type CustomLineType, type LayerGroup, type StyleBook } from './draft-look.js';
import { AXIS_NAME } from './drawing-frame.js';
import { isGeometry, type DraftEntity, type DraftLayer, type Pt } from './draft-types.js';
import { inDrawOrder } from './draw-order.js';
import { falseTopMark } from './levelall/false-top.js';
import type { HatchPattern } from './hatch-pattern.js';
import type { Rect } from './sheet-frame.js';
import type { SheetText } from './sheet-graphic.js';
import { drawAxis, drawCurve, drawHatch, drawLeader, drawLevel, lines, type MarkContext } from './sheet-marks.js';
import { drawSymbol } from './sheet-symbols.js';
import { figureWidthEm, tableWidthEm } from './text-advance.js';
import { drawTextFrame, paperBox, pushTextMask, upOf } from './sheet-text-frame.js';
import { liveSymbolContext, COORDINATE_LABELS, type SiteFrame } from './site-frame.js';
import { withLevelName, type NamedLevel } from './level-names.js';
import { findSymbol, type DraftSymbol } from './symbols.js';
import { asLineAlign, wrapWidthOf } from './text-wrap.js';
import { label, readableAngle, textInk, tickStrokes, type Frame, type SheetRef, type SheetStroke } from './sheet-stroke.js';
import type { SheetLocale } from './units-and-numbers.js';
import { annotationAtFactor, annotationFactor, viewportPaperUnit } from './viewport-annotation.js';
import { viewportHiddenLayers } from './view-templates.js';
import { namedView } from './cross-ref/named-view.js';
import { withReferenceLayer } from './cross-ref/reference-layer.js';
import { dxfMarkTag } from './dxf-mark.js';

/** What the viewports' drafts are drawn with: the project's drafts, layers, layer groups and styles, and the language of the figures. */
export interface SheetAnnotations {
  drafts: readonly DraftEntity[];
  layers: readonly DraftLayer[];
  groups: readonly LayerGroup[];
  /** The project's own line types, which a layer or a drafted line may name (absent: only the built-in ones). */
  lineTypes?: readonly CustomLineType[];
  book: StyleBook;
  /** The project's own hatch patterns (a pattern the library lacks); a hatch names its pattern. */
  patterns?: readonly HatchPattern[];
  /** The project's own symbols; a symbol names one, or a built-in. */
  symbols?: readonly DraftSymbol[];
  /** The model's frame, for the north arrow and the coordinate point; without it they are drawn as placed. */
  site?: SiteFrame;
  /** The project's storeys, whose names the level marks print beside their figure (#979); without them a mark prints the figure alone. */
  levels?: readonly NamedLevel[];
  locale: SheetLocale;
}

export type { SheetStroke };

const ROUND = 1e6;

/** What one drawing metre along x and along y is on the paper (`SheetRef.paper`): the mapping is affine, so these two steps say it all. */
function paperPerMetre(at: (p: Pt) => Point2D): NonNullable<SheetRef['paper']> {
  const o = at({ x: 0, y: 0 }), x = at({ x: 1, y: 0 }), y = at({ x: 0, y: 1 });
  const r = (v: number): number => Math.round(v * ROUND) / ROUND + 0;
  return { ex: { x: r(x.x - o.x), y: r(x.y - o.y) }, ey: { x: r(y.x - o.x), y: r(y.y - o.y) } };
}

/**
 * The drafts on `vp`'s view, on the paper. `at` maps a drawing point to the paper; `box` is what a crop or a detail shows (none: a
 * viewport that fits its content, `viewport-room.ts`). It cuts the lines and leaves off what is outside: a text whose anchor is, a tick
 * or an arrow head whose point is, and the whole of a dimension, level mark, leader or text whose figure is, so no tick or triangle is
 * ever printed without its figure. A key plan prints no drafts, as on the sheet.
 */
export function viewportAnnotations(
  input: { view: ProjectView | undefined; vp: SheetViewport; at: (p: Pt) => Point2D; frame: Frame; box: Rect | null; plane?: SectionPlaneConfig },
  a: SheetAnnotations,
): { strokes: SheetStroke[]; texts: SheetText[] } {
  const { view, vp, at, frame, box, plane } = input;
  const out: { strokes: SheetStroke[]; texts: SheetText[] } = { strokes: [], texts: [] };
  if (vp.keyPlanOf !== undefined) return out;
  const hidden = viewportHiddenLayers(view, vp);
  const layerOf = new Map(withReferenceLayer(a.layers).map((l) => [l.id, l]));
  const clip = (pts: Point2D[]) => (box ? clipPolyline(pts, box) : [pts]);
  // A detail's crop stops its drawing, not its dimensions and level marks: a chain through the layers of what the crop cuts stands beyond the edge (`dimall/detail-plan.ts`), and its level marks stand beside it (`levelall/plan.ts`).
  const detailed = view?.detail !== undefined;
  // Annotation prints at the paper size it was drawn for, whatever scale the viewport shows the view at.
  const paperUnit = viewportPaperUnit(vp.scale);
  const factor = annotationFactor(vp.scale, view?.scale);
  const mmPerMetre = 1000 / vp.scale;
  const own = a.symbols ?? [];
  // Scale bar, north arrow and coordinate points follow this viewport's scale and the model, as the sheet's do (`siteplan/live-symbols.ts`).
  const axis = plane ? AXIS_NAME[plane.axis] : 'down';
  const live = a.site ? liveSymbolContext(a.site, plane, axis, vp.scale, a.locale, COORDINATE_LABELS) : null;
  const context = (colour: string, look: MarkContext['look']): MarkContext => ({ at, frame, clip, box, mmPerMetre, colour, look, locale: a.locale, patterns: a.patterns ?? [], out });
  for (const e of inDrawOrder(a.drafts, a.layers)) {
    if (e.viewId !== vp.viewId || falseTopMark(view, e)) continue;
    const layer = layerOf.get(e.layerId);
    if (layer && !layerShows(layer, a.groups, { view: hidden })) continue;
    // A layer switched off for printing is on the screen only (the app's sheet marks it `data-print-ignore`).
    if (!layerPrints(layer)) continue;
    const colour = layer?.color ?? '#000';
    const shape = e.shape;
    const [s0, t0] = [out.strokes.length, out.texts.length];
    /** What each stroke and text this entity prints belongs to, for the drawing check (`SheetRef`). */
    const ref = (part?: SheetRef['part'], leaderMm?: number): SheetRef => ({ viewId: vp.viewId, entity: e.id, kind: e.shape.type, ...(part ? { part } : {}), ...(leaderMm ? { leaderMm } : {}), ...(e.shape.type === 'text' && !e.shape.leader ? { paper: paperPerMetre(at) } : {}) });
    /** Everything this entity drew goes on its drafting layer in the DXF, as the app's sheet tags it (#619). */
    const tagged = (tags: DxfTags) => {
      for (let i = s0; i < out.strokes.length; i++) out.strokes[i] = { ...out.strokes[i], dxf: tags };
      for (let i = t0; i < out.texts.length; i++) out.texts[i] = { ...out.texts[i], dxf: tags };
    };
    if (isGeometry(shape)) {
      const pen = entityPen(layer, e.params, a.lineTypes);
      drawCurve(shape, pen, { at, clip, out });
      tagged({ ...lineTags(layer, pen.own), ...dxfMarkTag(e) });
      continue;
    }
    const mark = context(colour, lookOf(a.book, e.params));
    const sized = annotationAtFactor(withLevelName(shape, view, a.levels), factor, (id) => findSymbol(id, own)?.unit === 'paper');
    const look = mark.look;
    if (sized.type === 'text') {
      const px = sized.height * mmPerMetre;
      const deg = readableAngle(sized.rotation, frame);
      out.texts.push(...lines(sized.text, at(sized.p), px, deg, sized.align, 0, textInk(look.text, look.text.color ?? colour), asLineAlign(look.text.align) ?? 'left', look.text, wrapWidthOf(sized)));
      drawTextFrame(sized, mark, look.text, look.text.color ?? colour);
    } else if (sized.type === 'leader') drawLeader(sized, mark);
    else if (sized.type === 'level') drawLevel(sized, detailed ? { ...mark, clip: (pts) => [pts], box: null } : mark);
    else if (sized.type === 'axis') drawAxis(sized, mark);
    else if (sized.type === 'hatch') drawHatch(sized, mark);
    else if (sized.type === 'symbol') {
      drawSymbol(sized, mark, { own, live, axis });
    } else {
      const dim = look.dim;
      const dimClip = detailed ? (pts: Point2D[]) => [pts] : clip, dimBox = detailed ? null : box;
      // A figure moved off its line carries its leader, among the layout's lines (`dimension-figure.ts`).
      const layout = dimensionLayout(sized, dimLayoutOptions(dim, paperUnit, a.locale), { up: upOf(frame), right: frame.kx });
      const ink = dim.color ?? colour;
      // The sheet's widths for a dimension on paper (`strokeScale` 0.25): lines 0.75 of it, ticks 1.5.
      const { straight, arc } = layoutRuns(layout);
      const lineRuns = straight.flatMap((l) => dimClip([at(l.a), at(l.b)]));
      out.strokes.push({ colour: ink, width: 0.1875, runs: lineRuns, ref: ref('line'), ...(sized.type === 'dimension' ? sheetDimension(sized, layout, lineRuns, at, dim) : sized.type === 'radial' || sized.type === 'angular' ? sheetCurved(sized, layout, lineRuns, at, dim) : {}) });
      // An arc leader is one run, an arc to the DXF while nothing crops it.
      if (arc) {
        const run = arc.map(at);
        const pieces = dimClip(run);
        out.strokes.push({ colour: ink, width: 0.1875, runs: pieces, ref: ref('line'), ...(pieces.length === 1 && pieces[0].length === run.length ? { arc: true } : {}) });
      }
      const tips = layout.ticks.map((tick) => {
        const p = at(tick.at);
        const q = at({ x: tick.at.x + tick.dir.x, y: tick.at.y + tick.dir.y });
        return { p, dir: { x: q.x - p.x, y: q.y - p.y } };
      });
      out.strokes.push(...tickStrokes(dim.arrow, tips.filter((t) => !dimBox || pointInBox(t.p, dimBox)), Math.max(dim.arrowSize, 0.75), ink, 0.375).map((s) => ({ ...s, ref: ref('tick') })));
      const px = sized.height * mmPerMetre;
      // Above the line in the text's own frame (screen-up for a level line, screen-left for an upright one); centred breaks the line under it.
      const shift = dim.placement === 'centered' ? px * 0.35 : dim.placement === 'below' ? dim.textGap + px * 0.8 : -dim.textGap;
      const homeOf = ({ textAt: _moved, upright: _upright, ...own }: Extract<typeof sized, { type: 'dimension' }>, from: Pt): { home?: Point2D } => {
        const place = dimensionLayout(own, dimLayoutOptions(dim, paperUnit, a.locale), { up: upOf(frame), right: frame.kx });
        // A figure its style puts at an end of its line is anchored by that end, a moved one by its middle: no shift says where it would stand.
        if (place.textAlign) return {};
        const [p, q] = [at(from), at(place.textAt)];
        return { home: { x: q.x - p.x, y: q.y - p.y } };
      };
      // The leader of a figure moved off its line: the layout's lines past the extension lines and the dimension line.
      const leader = sized.type === 'dimension' ? layout.lines.slice(3).reduce((sum, l) => sum + Math.hypot(at(l.b).x - at(l.a).x, at(l.b).y - at(l.a).y), 0) : 0;
      if (sized.type === 'dimension' && sized.mask) {
        const size = Math.max(px, 1), half = figureWidthEm(layout.label, look.text, tableWidthEm) * size / 2;
        pushTextMask(mark, at(layout.textAt), readableAngle(layout.textAngle, frame), paperBox(size, -half, half, shift));
      }
      out.texts.push({ ...label(at(layout.textAt), layout.label, Math.max(px, 1), readableAngle(layout.textAngle, frame), shift, layout.textAlign ?? 'center', textInk(look.text, look.text.color ?? dim.color ?? colour)), ref: { ...ref('figure', leader), ...(leader > 0 && sized.type === 'dimension' ? homeOf(sized, layout.textAt) : {}) } });
    }
    if (box && out.texts.length > t0 && !(detailed && (sized.type === 'dimension' || sized.type === 'level'))) {
      const shown = out.texts.splice(t0).filter((t) => pointInBox(t.at, box));
      out.texts.push(...shown);
      // A grid line crosses a crop without its bubble, and a symbol is a drawing; any other mark goes with its figure.
      if (shown.length === 0 && sized.type !== 'axis' && sized.type !== 'symbol') out.strokes.length = s0;
    }
    tagged({ ...layerTags(layer, cadKindOf(shape)), ...dxfMarkTag(e) });
    for (let i = s0; i < out.strokes.length; i++) if (!out.strokes[i].ref) out.strokes[i] = { ...out.strokes[i], ref: ref() };
    const names = namedView(e);
    for (let i = t0; i < out.texts.length; i++) if (!out.texts[i].ref) out.texts[i] = { ...out.texts[i], ref: { ...ref(), ...(names ? { names } : {}) } };
  }
  return out;
}
