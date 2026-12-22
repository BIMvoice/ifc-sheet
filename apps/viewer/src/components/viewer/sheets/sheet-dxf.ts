/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A sheet (or any drawn SVG) as DXF R2000 (`dxf-r2000.ts`), exactly as it
 * is drawn: the live SVG is walked, every stroked path, line, rect, circle
 * and text taken to DXF units (Y up) through its own transform. Straight
 * path pieces are read as they are; arcs and curves are sampled by the
 * browser (`getPointAtLength`). Whatever a viewport clips is clipped here
 * too (DXF has no clipping). Each element goes on the layer its nearest
 * tagged ancestor names (`dxf-tags.ts`): drafted lines and annotations on
 * their drafting layer — with its colour, line weight and line type — the
 * generated drawing on CUT / SEEN / HIDDEN / HATCH / SYMBOLS with its pens,
 * the sheet on FRAME / TITLEBLOCK / VIEWPORT-LABELS. Fills are left out, but a
 * colour scheme's (#92: its rooms, elements and legend swatches, tagged
 * `data-dxf-fill="solid"`), which go out as solid hatches, and the pattern hatch over a room or a cut face (`data-dxf-pattern`, #493), a HATCH with the pattern's definition; so are raster images (a 3D view captured as one): `exportSheetDxf` and
 * the issue say which.
 */

import { zipSync } from 'fflate';
import { DxfR2000, type DxfTextFace } from './dxf-r2000';
import { uniqueNames } from '@/issue/output';
import { downloadFile, sanitizeFilename } from '@/lib/export/download';
import { paperOf } from '@/project/sheets';
import { useProjectStore } from '@/project/project-store';
import { rasterViewNames } from '@/project/view-raster';
import { omittedUnderlayViewNames } from '@/underlay/underlay';
import { toast } from '@/components/ui/toast';
import { resolve } from '@/i18n/registry';
import type { ProjectSheet } from '@/project/types';
import type { CadLayerRule } from '@/project/cad-layers';
import { layerAndPens } from './dxf-cad-layers';
import { dxfCadRules, frameInUnits, insunitsOf, isModelUnits, modelPoint, type DxfUnits, type ModelFrame } from '@bimvoice/ifcsheet/dxf';
import { useDxfExportOptions } from './dxf-export-options';
import { clipLoop } from './dxf-hatch';
import { clipPolyline, SAMPLE_MM, sampledSubpaths, STRAIGHT, straightSubpaths, type P, type Rect } from './sheet-dxf-paths';
import { findPattern } from '@/drafting/hatch/library';
import { parsePat } from '@/drafting/hatch/pattern';
import { dxfMarkField, dxfMarkNames } from '@bimvoice/ifcsheet';

/** The title block's block name, and its key in the writer (the engine's `sheet-dxf.ts` names it alike). */
const TITLE_BLOCK = 'TITLEBLOCK';

function layerOf(el: Element): string {
  return el.closest('[data-dxf-layer]')?.getAttribute('data-dxf-layer') ?? 'SHEET';
}

/** The layers of a drawing's own pens (the engine's `PenLayer`). */
const PEN_LAYERS: ReadonlySet<string> = new Set(['HIDDEN', 'SEEN', 'CUT', 'SYMBOLS', 'HATCH', 'MEMBRANE']);

/** The face a table's text is set in (`data-dxf-font` and `data-dxf-italic`, #500); absent on every other text, which is the sheet's Inter. */
function faceOf(el: Element): DxfTextFace | undefined {
  const font = el.getAttribute('data-dxf-font');
  return font === 'sans' || font === 'serif' || font === 'mono' ? { font, italic: el.hasAttribute('data-dxf-italic') } : undefined;
}

const tag = (el: Element, name: string) => el.closest(`[data-dxf-${name}]`)?.getAttribute(`data-dxf-${name}`) ?? undefined;

function strokeOf(el: Element): string | null {
  const stroke = getComputedStyle(el).stroke;
  return !stroke || stroke === 'none' || stroke === 'transparent' || /rgba\(.*,\s*0\)$/.test(stroke) ? null : stroke;
}

/** The sheet's DXF as the export options choose (#831): layers by pen or element, units of the paper or of the model (each viewport at its true size in metres, or in millimetres, #1078). */
export function sheetDxf(svg: SVGSVGElement, sheet: ProjectSheet): Uint8Array {
  const { layers, units } = useDxfExportOptions.getState();
  const cad = dxfCadRules(useProjectStore.getState().cadLayers, layers);
  if (isModelUnits(units)) return svgToDxf(svg, paperOf(sheet).h, `units: ${units === 'model-mm' ? 'millimetres' : 'metres'} (model 1:1), sheet ${sheet.number} ${sheet.name}`, 1, cad, units);
  return svgToDxf(svg, paperOf(sheet).h, `units: millimetres (paper), sheet ${sheet.number} ${sheet.name}`, 1, cad);
}

/**
 * In model units, the sheet's working file per view: each view is at its own model coordinates, so two storeys in one file lay one on
 * the other (the DXF audit of 2026-12-18). Null on paper or for a sheet of one view, which keeps its one file (`sheetDxf`). The engine
 * writes the same files (`sheetDxfFiles`).
 */
export function sheetDxfViews(svg: SVGSVGElement, sheet: ProjectSheet): { view: string; data: Uint8Array }[] | null {
  const { layers, units } = useDxfExportOptions.getState();
  if (!isModelUnits(units)) return null;
  // By view, not by viewport: a view placed twice stands at one place in the model, so it is one file, as the engine writes it. A viewport
  // with no lines (an image) has no file.
  const byView = new Map<string, Element[]>();
  for (const frame of svg.querySelectorAll('[data-dxf-frame]')) {
    if (![...frame.querySelectorAll('path, line, polyline, polygon, rect, circle, ellipse')].some((el) => !el.closest('clipPath, defs'))) continue;
    const id = frame.getAttribute('data-viewport-id') ?? '';
    const viewId = sheet.viewports?.find((v) => v.id === id)?.viewId ?? id;
    byView.set(viewId, [...(byView.get(viewId) ?? []), frame]);
  }
  if (byView.size <= 1) return null;
  const { cadLayers, views } = useProjectStore.getState();
  const cad = dxfCadRules(cadLayers, layers);
  return [...byView].map(([viewId, frames]) => {
    const view = views.find((v) => v.id === viewId)?.name ?? viewId;
    return { view, data: svgToDxf(svg, paperOf(sheet).h, `units: ${units === 'model-mm' ? 'millimetres' : 'metres'} (model 1:1), sheet ${sheet.number} ${sheet.name}, ${view}`, 1, cad, units, frames) };
  });
}

/** Where a viewport's drawing is on the sheet (`data-dxf-frame`: x y mm-per-metre), or null; in a working file's `units`, per drawing unit (`frameInUnits`). */
function frameOf(el: Element, units: DxfUnits = 'model'): ModelFrame | null {
  const v = el.closest('[data-dxf-frame]')?.getAttribute('data-dxf-frame')?.split(' ').map(Number);
  return v && v.length === 3 && v.every(Number.isFinite) && v[2] > 0 ? frameInUnits({ x: v[0], y: v[1], s: v[2] }, units) : null;
}

/**
 * Any drawn SVG as DXF: its user units become DXF units, y flipped about
 * `h` (y_dxf = h − y_svg) so the drawing reads the same way up. `cad` is the
 * project's CAD layer standard (default: the open
 * project's): the layer, colour, pen and line type an element goes on
 * (`layerAndPens`); empty, the layers its tags name. `units` `model` (#831): only what
 * stands in a viewport (`data-dxf-frame`) is written, each point taken from
 * the paper to the model in metres (`model-mm`: millimetres, #1078), as the sheet reads it and never mirrored
 * (`modelPoint`): a plan's x and y are the IFC's.
 */
export function svgToDxf(svg: SVGSVGElement, h: number, comment: string, patternScale = 1, cad: readonly CadLayerRule[] = useProjectStore.getState().cadLayers ?? [], units: DxfUnits = 'paper', only?: readonly Element[]): Uint8Array {
  const model = isModelUnits(units);
  const root = svg.getScreenCTM()?.inverse();
  const insunits = insunitsOf(units);
  const writer = new DxfR2000(model ? 1 / (frameOf(only?.[0] ?? svg.querySelector('[data-dxf-frame]') ?? svg, units)?.s ?? 1000) : patternScale);
  for (const l of useProjectStore.getState().lineTypes ?? []) writer.defineLineType(l.id, l.name, l.dash);
  if (!root) return writer.bytes(comment, insunits);
  // Element-local → paper millimetres, Y up.
  const mapper = (el: SVGGraphicsElement) => {
    const m = root.multiply(el.getScreenCTM() ?? new DOMMatrix());
    const frame = model ? frameOf(el, units) : null;
    return (p: P): P => {
      const q = new DOMPoint(p.x, p.y).matrixTransform(m);
      return frame ? modelPoint(frame, q) : { x: q.x, y: h - q.y };
    };
  };
  // The viewport frame an element is clipped to, in paper millimetres (Y up).
  const clipOf = (el: Element): Rect | null => {
    const holder = el.closest('[clip-path]');
    const id = holder?.getAttribute('clip-path')?.match(/url\(#(.+)\)/)?.[1];
    const rect = id ? svg.querySelector(`clipPath[id="${CSS.escape(id)}"] rect`) as SVGRectElement | null : null;
    if (!rect) return null;
    const x = rect.x.baseVal.value, y = rect.y.baseVal.value, w = rect.width.baseVal.value, hh = rect.height.baseVal.value;
    const frame = model ? frameOf(el, units) : null;
    if (frame) {
      const a = modelPoint(frame, { x, y }), b = modelPoint(frame, { x: x + w, y: y + hh });
      return { x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), y0: Math.min(a.y, b.y), y1: Math.max(a.y, b.y) };
    }
    return { x0: x, x1: x + w, y0: h - (y + hh), y1: h - y };
  };
  // In a working file the sheet's own parts (frame, title block, notes) and a viewport's title are left out: they are not the building.
  // A cut face's pattern: one HATCH (its strokes skipped), or with `hatches: 'strokes'` its strokes as lines and no HATCH (`dxfIgnore`).
  const strokes = useDxfExportOptions.getState().hatches === 'strokes';
  const skip = (el: Element) => !!el.closest(`[data-export-ignore="true"], [data-export-ignore-dxf="true"], ${strokes ? '' : '[data-export-ignore-dxf="pattern"], '}clipPath, defs`) || (model && (!el.closest('[data-dxf-frame]') || layerOf(el) === 'VIEWPORT-LABELS' || (only !== undefined && !only.some((g) => g.contains(el)))));
  // Paper millimetres of an element's size in the file's units: one in paper, 1/s of a metre in a model.
  const unitOf = (el: Element) => (model ? 1 / (frameOf(el, units)?.s ?? 1) : 1);

  const symbolBase = new Map<string, P>();
  const markName = dxfMarkNames();
  const emit = (el: SVGGraphicsElement, subpaths: { pts: P[]; closed: boolean }[]) => {
    const stroke = strokeOf(el);
    if (!stroke) return;
    const map = mapper(el);
    const pens = layerAndPens(cad, (n) => tag(el, n), layerOf(el), stroke);
    const layer = writer.layer(pens.name, pens.layer);
    const clip = clipOf(el);
    const inside = (p: P) => !clip || (p.x >= clip.x0 && p.x <= clip.x1 && p.y >= clip.y0 && p.y <= clip.y1);
    // A dimension's arc leader (`data-dxf-arc`, #1018): one ARC while nothing clips it.
    const arc = el.getAttribute('data-dxf-arc') === 'true';
    // A drawing pen's lines are joined end to end, as the engine writes them; what a person drafted stays as it was drawn.
    if (PEN_LAYERS.has(layerOf(el)) && el.closest('[data-dxf-frame]')) {
      const runs = subpaths.flatMap((sub): { pts: P[]; closed: boolean }[] => {
        const pts = sub.pts.map(map);
        if (sub.closed && pts.length > 2 && pts.every(inside)) return [{ pts, closed: true }];
        return clipPolyline(sub.closed && pts.length > 2 ? [...pts, pts[0]] : pts, clip).map((piece) => ({ pts: piece, closed: false }));
      });
      // A door's or window's symbol is a block of its own with one INSERT (DXF audit item 7), as the engine writes it: its thin, heavy and
      // dashed paths in one viewport are one block, at the first point drawn.
      const block = el.getAttribute('data-dxf-block');
      const first = runs[0]?.pts[0];
      if (block && first) {
        const key = `${el.closest('[data-viewport-id]')?.getAttribute('data-viewport-id') ?? ''}|${block}`;
        const base = symbolBase.get(key) ?? first;
        symbolBase.set(key, base);
        writer.symbol(key, block, base, layer, pens.own, () => writer.strokes(runs.map((r) => ({ ...r, pts: r.pts.map((q) => ({ x: q.x - base.x, y: q.y - base.y })) })), layer, pens.own));
      } else writer.strokes(runs, layer, pens.own);
      return;
    }
    for (const sub of subpaths) {
      const pts = sub.pts.map(map);
      if (arc && !sub.closed && pts.every(inside)) {
        writer.arc(pts, layer, pens.own);
        continue;
      }
      // A closed outline nothing clips stays one closed polyline.
      if (sub.closed && pts.length > 2 && pts.every(inside)) {
        writer.polyline(pts, layer, pens.own, true);
        continue;
      }
      if (sub.closed && pts.length > 2) pts.push(pts[0]);
      for (const piece of clipPolyline(pts, clip)) {
        if (piece.length === 2) writer.line(piece[0], piece[1], layer, pens.own);
        else if (piece.length > 2) writer.polyline(piece, layer, pens.own);
      }
    }
  };

  // A solid fill: every loop of the path, clipped as a shape to its viewport, as one hatch in the fill's own colour.
  const hatch = (el: SVGGraphicsElement, subpaths: { pts: P[]; closed: boolean }[]) => {
    const map = mapper(el);
    const colour = getComputedStyle(el).fill;
    if (!colour || colour === 'none') return;
    const pens = layerAndPens(cad, (n) => tag(el, n), layerOf(el), colour);
    const clip = clipOf(el);
    const loops = subpaths.filter((s) => s.pts.length > 2).map((s) => (clip ? clipLoop(s.pts.map(map), clip) : s.pts.map(map)));
    writer.hatch(loops, writer.layer(pens.name, pens.layer), pens.own);
  };

  // A colour scheme's hatch over its rooms (#493): the rooms as one HATCH of the pattern, over the solid one of their colour. A cut face's
  // pattern (`data-dxf-pattern-axes`, `Pen.patterns`): each face one HATCH, the pattern laid where the sheet's strokes lay it.
  const patterns = parsePat(useProjectStore.getState().hatchPatterns ?? '').patterns;
  const patternHatch = (el: SVGPathElement) => {
    const pattern = findPattern(el.getAttribute('data-dxf-pattern') ?? '', patterns);
    const unit = Number(el.getAttribute('data-dxf-pattern-unit'));
    const axes = (el.getAttribute('data-dxf-pattern-axes') ?? '').split(' ').map(Number);
    const framed = axes.length === 6 && axes.every(Number.isFinite);
    if (!pattern || !(framed || unit > 0)) return;
    const d = el.getAttribute('d') ?? '';
    const map = mapper(el);
    const clip = clipOf(el);
    const all = STRAIGHT.test(d) ? straightSubpaths(d) : sampledSubpaths(el, d);
    const loopsOf = (subpaths: readonly { pts: P[] }[]) => subpaths.filter((s) => s.pts.length > 2).map((s) => (clip ? clipLoop(s.pts.map(map), clip) : s.pts.map(map)));
    const pens = layerAndPens(cad, (n) => tag(el, n), layerOf(el), tag(el, 'color') ?? '#000000');
    const layer = writer.layer(pens.name, pens.layer);
    if (!framed) {
      writer.patternHatch(loopsOf(all), pattern, unit * unitOf(el), layer, pens.own);
      return;
    }
    const at = { o: map({ x: axes[0], y: axes[1] }), x: map({ x: axes[2], y: axes[3] }), y: map({ x: axes[4], y: axes[5] }) };
    const regions = (el.getAttribute('data-dxf-pattern-regions') ?? String(all.length)).split(' ').map(Number);
    let from = 0;
    for (const n of regions) {
      writer.patternHatch(loopsOf(all.slice(from, from + n)), pattern, at, layer, pens.own);
      from += n;
    }
  };

  // The line types are defined at the first viewport's scale; a viewport at another scale draws its dashes at its own (group code 48).
  const firstScale = model ? frameOf(only?.[0] ?? svg.querySelector('[data-dxf-frame]') ?? svg, units)?.s : undefined;
  // One element as it is drawn: a pattern or solid fill, a text, or its stroked outline.
  const draw = (el: SVGGraphicsElement): void => {
    if (firstScale) writer.setEntityLineTypeScale(firstScale / (frameOf(el, units)?.s ?? firstScale));
    if (el instanceof SVGPathElement && el.hasAttribute('data-dxf-pattern')) {
      if (!(strokes && el.hasAttribute('data-dxf-pattern-axes'))) patternHatch(el);
      return;
    }
    if (el.getAttribute('data-dxf-fill') === 'solid') {
      const d = el instanceof SVGPathElement ? el.getAttribute('d') ?? '' : '';
      if (el instanceof SVGPathElement) {
        const subpaths = STRAIGHT.test(d) ? straightSubpaths(d) : sampledSubpaths(el, d);
        hatch(el, subpaths);
        emit(el, subpaths); // the outline, where the path has a stroke
      }
      return;
    }
    if (el instanceof SVGTextElement) {
      const text = el.textContent?.trim();
      if (!text) return;
      const map = mapper(el);
      const size = parseFloat(getComputedStyle(el).fontSize) || 2.5;
      const m = root.multiply(el.getScreenCTM() ?? new DOMMatrix());
      const scale = Math.hypot(m.a, m.b);
      const at = map({ x: el.x.baseVal[0]?.value ?? 0, y: el.y.baseVal[0]?.value ?? 0 });
      const anchor = getComputedStyle(el).textAnchor;
      const fill = getComputedStyle(el).fill || '#000';
      const pens = layerAndPens(cad, (n) => tag(el, n), layerOf(el), fill);
      const options = { rotationDeg: (-Math.atan2(m.b, m.a) * 180) / Math.PI, align: anchor === 'middle' ? 'center' : anchor === 'end' ? 'right' : 'left', pen: pens.own, face: faceOf(el) } as const;
      // A title block field's value, or a level mark's figure, is an editable attribute of its block, as the engine writes it.
      const marked = el.closest('[data-dxf-mark]'), mark = marked?.getAttribute('data-dxf-mark');
      const field = mark ? dxfMarkField(mark, marked?.getAttribute('data-dxf-field')) : el.closest('[data-title-block]') ? el.getAttribute('data-dxf-field') : null;
      if (field) writer.inBlock(mark ?? TITLE_BLOCK, mark ? markName(mark) : TITLE_BLOCK, () => writer.attribute(mark ?? TITLE_BLOCK, field, at, text, size * scale * unitOf(el) * 0.72, writer.layer(pens.name, pens.layer), options));
      else writer.text(at, text, size * scale * unitOf(el) * 0.72, writer.layer(pens.name, pens.layer), options);
      return;
    }
    if (el instanceof SVGLineElement) {
      emit(el, [{ pts: [{ x: el.x1.baseVal.value, y: el.y1.baseVal.value }, { x: el.x2.baseVal.value, y: el.y2.baseVal.value }], closed: false }]);
      return;
    }
    if (el instanceof SVGRectElement) {
      const x = el.x.baseVal.value, y = el.y.baseVal.value, w = el.width.baseVal.value, hh = el.height.baseVal.value;
      emit(el, [{ pts: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + hh }, { x, y: y + hh }], closed: true }]);
      return;
    }
    if (el instanceof SVGPolygonElement) {
      // Straight sides: its own corners, as they are (a hexagon tag frame, #924), not samples that cut them.
      const n = (el.getAttribute('points') ?? '').trim().split(/[\s,]+/).map(Number);
      const pts = Array.from({ length: Math.floor(n.length / 2) }, (_, i) => ({ x: n[2 * i], y: n[2 * i + 1] }));
      if (pts.length >= 2 && pts.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))) {
        emit(el, [{ pts, closed: true }]);
        return;
      }
    }
    const d = el instanceof SVGPathElement ? el.getAttribute('d') ?? '' : '';
    if (el instanceof SVGPathElement && STRAIGHT.test(d)) emit(el, straightSubpaths(d));
    else if (el instanceof SVGPathElement) emit(el, sampledSubpaths(el, d));
    else if (el instanceof SVGGeometryElement) {
      // circle, ellipse, polyline, polygon: sampled along their outline.
      const length = el.getTotalLength();
      const n = Math.max(8, Math.ceil(length / SAMPLE_MM));
      const pts = Array.from({ length: n }, (_, i) => {
        const q = el.getPointAtLength((length * i) / n);
        return { x: q.x, y: q.y };
      });
      emit(el, [{ pts, closed: !(el instanceof SVGPolylineElement) }]);
    }
    };

  // A whole dimension (`data-dxf-dimension` for a linear one, `data-dxf-curved` for a radius, diameter or angle: the drafting graphics' tags)
  // is one DIMENSION entity whose block holds its paths and figure as drawn; one its viewport clips stays loose lines and text, as a
  // DIMENSION cannot be partly drawn.
  const dimension = (group: SVGGraphicsElement): void => {
    const parts = Array.from(group.querySelectorAll<SVGGraphicsElement>('path, line, polyline, polygon, rect, circle, text')).filter((el) => !skip(el));
    const curved = (group.getAttribute('data-dxf-curved') ?? '').split(' ');
    const v = curved.length > 1 ? curved.slice(1).map(Number) : (group.getAttribute('data-dxf-dimension') ?? '').split(' ').map(Number);
    const kind = curved.length > 1 ? curved[0] : null;
    const count = kind === 'angular' ? 10 : kind ? 6 : 12;
    const line = parts.find((el): el is SVGPathElement => el instanceof SVGPathElement);
    const figure = parts.find((el): el is SVGTextElement => el instanceof SVGTextElement);
    const label = figure?.textContent?.trim();
    if (v.length !== count || !v.every(Number.isFinite) || !line || !figure || !label) return parts.forEach(draw);
    const map = mapper(group);
    // The points the dimension measures: the first four of a linear one, the shape's own of a radial or angular one.
    const nPoints = kind === 'angular' ? 4 : kind ? 2 : 4;
    const pts = Array.from({ length: nPoints }, (_, i) => map({ x: v[i * 2], y: v[i * 2 + 1] }));
    const clip = clipOf(line);
    if (clip && pts.some((p) => p.x < clip.x0 || p.x > clip.x1 || p.y < clip.y0 || p.y > clip.y1)) return parts.forEach(draw);
    const o = map({ x: 0, y: 0 }), e = map({ x: 1, y: 0 }), unit = Math.hypot(e.x - o.x, e.y - o.y);
    const m = root.multiply(figure.getScreenCTM() ?? new DOMMatrix());
    const textHeight = (parseFloat(getComputedStyle(figure).fontSize) || 2.5) * Math.hypot(m.a, m.b) * unitOf(figure) * 0.72;
    const at = mapper(figure)({ x: figure.x.baseVal[0]?.value ?? 0, y: figure.y.baseVal[0]?.value ?? 0 });
    const pens = layerAndPens(cad, (n) => tag(line, n), layerOf(line), strokeOf(line) ?? '#000000');
    const layer = writer.layer(pens.name, pens.layer);
    if (kind) {
      const [p0, p1, p2, p3] = pts, [size, flags] = v.slice(nPoints * 2);
      const points = kind === 'angular' ? { kind: 'angular' as const, c: p0, a: p1, b: p2, arc: p3, text: at }
        : kind === 'diameter' ? { kind: 'diameter' as const, a: p0, b: p1, text: at } : { kind: 'radius' as const, c: p0, rim: p1, text: at };
      writer.dimension(points, { textHeight, arrowSize: size * unit, tick: (flags & 2) === 2, extGap: 0, extOver: 0, above: (flags & 4) === 4 }, label, layer, pens.own, () => parts.forEach(draw));
      return;
    }
    const [a, b, from, to] = pts;
    writer.dimension({ a, b, from, to, text: at, aligned: (v[11] & 1) === 1 },
      { textHeight, arrowSize: v[10] * unit, tick: (v[11] & 2) === 2, extGap: v[8] * unit, extOver: v[9] * unit, above: (v[11] & 4) === 4 },
      label, layer, pens.own, () => parts.forEach(draw));
  };

  const dimensions = new Set<Element>();
  const met = new Map<string, Element>();
  for (const el of Array.from(svg.querySelectorAll<SVGGraphicsElement>('path, line, rect, circle, ellipse, polyline, polygon, text'))) {
    if (skip(el)) continue;
    const group = el.closest<SVGGraphicsElement>('[data-dxf-dimension], [data-dxf-curved]');
    // The title block is one block at the sheet's origin (its fields' values attributes), and so is each level mark, as the engine writes them.
    const mark = el.closest('[data-dxf-mark]')?.getAttribute('data-dxf-mark');
    if (mark && !met.has(mark)) met.set(mark, el);
    if (!group && mark) writer.inBlock(mark, markName(mark), () => draw(el));
    else if (!group && el.closest('[data-title-block]')) writer.inBlock(TITLE_BLOCK, TITLE_BLOCK, () => draw(el));
    else if (!group) draw(el);
    else if (!dimensions.has(group)) {
      dimensions.add(group);
      dimension(group);
    }
  }
  // Each mark's INSERT once, in the order the marks were met and on the layer of its first part, as the engine places them.
  for (const [mark, part] of met) {
    const pens = layerAndPens(cad, (n) => tag(part, n), layerOf(part), part.getAttribute('data-dxf-color') ?? '#000000');
    writer.insertBlock(mark, writer.layer(pens.name, pens.layer));
  }
  const titleBlock = svg.querySelector('[data-title-block]');
  if (titleBlock) {
    const pens = layerAndPens(cad, (n) => tag(titleBlock, n), 'TITLEBLOCK', '#000000');
    writer.insertBlock(TITLE_BLOCK, writer.layer(pens.name, pens.layer));
  }
  return writer.bytes(comment, insunits);
}

export function exportSheetDxf(svg: SVGSVGElement, sheet: ProjectSheet): void {
  const name = sanitizeFilename(`${sheet.number} ${sheet.name}`, { fallback: 'sheet' });
  const views = sheetDxfViews(svg, sheet);
  // Several files are one ZIP: a browser may stop all but the first of several downloads.
  if (views) {
    const names = uniqueNames(views.map((v) => `${sanitizeFilename(`${sheet.number} ${v.view}`, { fallback: 'sheet' })}.dxf`));
    downloadFile(zipSync(Object.fromEntries(views.map((v, i) => [names[i], v.data]))), `${name}.zip`, 'application/zip');
  } else downloadFile(sheetDxf(svg, sheet), `${name}.dxf`, 'application/dxf');
  // A raster viewport comes out as an empty frame: say so, and where the image is.
  const rasters = rasterViewNames(sheet, useProjectStore.getState().views);
  if (rasters.length > 0) toast.error(resolve('sheets.dxf.rasterOmitted', { views: rasters.join(', ') }), `dxf-raster-${sheet.id}`);
  // An underlay the sheet prints is a picture too: the DXF leaves it out, and says so.
  const state = useProjectStore.getState();
  const underlays = omittedUnderlayViewNames(sheet, state.views, state.underlays);
  if (underlays.length > 0) toast.error(resolve('sheets.dxf.underlayOmitted', { views: underlays.join(', ') }), `dxf-underlay-${sheet.id}`);
}
