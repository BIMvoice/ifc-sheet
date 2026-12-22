/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A sheet's line work written straight into the PDF page, not through svg2pdf.
 *
 * svg2pdf reads a path into a list of segments and hands jsPDF every point as a call of its own, and jsPDF keeps a
 * string per point until the file is written: on a large model that is millions of small objects for the pens of one
 * sheet. Here a pen's points go from its `d` text into the page a few thousand at a time (`PathContent`, the writer
 * the engine's PDF uses, `@bimvoice/ifcsheet/pdf-paths`), and nothing is kept per point.
 *
 * What is written is what svg2pdf 2.9 writes for the same element: the same numbers, in the same matrix, with the
 * same graphics state, clip and paint operator, so the page draws the same. That holds only for what this file reads
 * the way svg2pdf does, so it takes the plain cases and leaves the rest to svg2pdf (`holds` says which):
 *
 * - a `path` of absolute `M`, `L`, `H`, `V` and `Z`, a `polyline`, a `polygon` or a `line`;
 * - under the sheet's root and plain `g` groups only, none with a `transform`, a `style`, `display` or `visibility`;
 * - painted with plain colours (`#rgb`, `#rrggbb`, `rgb()`, `black`, `white`, `none`), no pattern and no marker;
 * - clipped, if at all, by clip paths made of plain rectangles.
 *
 * Text, images, curves, patterns and everything else stay with svg2pdf.
 */

import type { jsPDF, Matrix } from 'jspdf';
import { PathContent } from '@bimvoice/ifcsheet/pdf-paths';
import { floats, walkPath, walkPoints, type Sink } from './pdf-direct-walk';

type Rgb = readonly [number, number, number];
interface Box { x: number; y: number; w: number; h: number }
type Paint = 'S' | 'f' | 'f*' | 'B' | 'B*' | 'n';

/** What svg2pdf carries down the tree for a shape (its `AttributeState`), each value as its attribute set it. */
interface Look {
  fill: Rgb | null;
  stroke: Rgb | null;
  width: number;
  cap: string;
  join: string;
  miter: number;
  opacity: number;
  fillOpacity: number;
  strokeOpacity: number;
  evenOdd: boolean;
}

/**
 * What svg2pdf has written into the page's graphics state by the time it paints the shape. It writes a value where an
 * element changes it, so one that no element set is absent here and the page's own stays (svg2pdf's defaults: black
 * fill, width 1).
 */
interface Written {
  fill?: Rgb;
  stroke?: Rgb;
  width?: number;
  cap?: string;
  join?: string;
  dash?: { lengths: number[]; phase: number };
  miter?: number;
  fillAlpha?: number;
  strokeAlpha?: number;
}

interface Plan { kind: 'path' | 'polyline' | 'polygon' | 'line'; written: Written; paint: Paint; clips: Box[][]; stroked: boolean }

/** The line work of one sheet. */
export interface LineWork {
  /** Whether the element is drawn straight to the page; anything else goes through svg2pdf. */
  holds(el: Element): boolean;
  /** Draw elements `holds` said yes to, in order, on the current page of `w` by `h` (the document's unit). */
  draw(doc: jsPDF, els: readonly Element[], w: number, h: number): void;
}

const CAPS = new Set(['butt', 'round', 'square']);
const JOINS = new Set(['miter', 'round', 'bevel']);
/** The attributes this file does not read as svg2pdf does: an element with one, or under one, stays with svg2pdf. */
const NOT_READ = ['style', 'transform', 'display', 'visibility'];
const MARKERS = ['marker-start', 'marker-mid', 'marker-end'];
/** svg2pdf's reference to an element by id. */
const IRI = /url\(["']?#([^"']+)["']?\)/;

/** An attribute as svg2pdf reads it: absent and empty are the same. */
const attr = (el: Element, name: string): string | undefined => el.getAttribute(name) || undefined;

/** A colour: its channels, `null` for none, `undefined` for a text this file does not read (svg2pdf may). */
function colourOf(text: string): Rgb | null | undefined {
  const v = text.replace(/ /g, '').toLowerCase();
  if (v === 'none') return null;
  if (v === 'black') return [0, 0, 0];
  if (v === 'white') return [255, 255, 255];
  const long = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/.exec(v);
  if (long) return [parseInt(long[1], 16), parseInt(long[2], 16), parseInt(long[3], 16)];
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(v);
  if (short) return [parseInt(short[1] + short[1], 16), parseInt(short[2] + short[2], 16), parseInt(short[3] + short[3], 16)];
  const rgb = /^rgb\((\d{1,3}),(\d{1,3}),(\d{1,3})\)$/.exec(v);
  if (rgb) return [Math.min(255, parseInt(rgb[1], 10)), Math.min(255, parseInt(rgb[2], 10)), Math.min(255, parseInt(rgb[3], 10))];
  return undefined;
}

/** A clip path this file draws: plain rectangles and nothing else. */
function clipBoxes(clip: Element): Box[] | null {
  if (clip.localName.toLowerCase() !== 'clippath') return null;
  if (['clipPathUnits', 'clip-rule', 'clip-path', ...NOT_READ].some((n) => clip.hasAttribute(n))) return null;
  const boxes: Box[] = [];
  for (const child of Array.from(clip.children)) {
    if (child.localName.toLowerCase() !== 'rect' || child.children.length > 0) return null;
    if (child.getAttributeNames().some((n) => !['x', 'y', 'width', 'height'].includes(n))) return null;
    const box = { x: parseFloat(attr(child, 'x') ?? '0'), y: parseFloat(attr(child, 'y') ?? '0'), w: parseFloat(attr(child, 'width') ?? '0'), h: parseFloat(attr(child, 'height') ?? '0') };
    if (![box.x, box.y, box.w, box.h].every(Number.isFinite) || box.w <= 0 || box.h <= 0) return null;
    boxes.push(box);
  }
  return boxes.length > 0 ? boxes : null;
}

/** One element's attributes taken into `look` and `written` the way svg2pdf's `parseAttributes` and `applyAttributes` do; false when one is not read here. */
function take(el: Element, look: Look, written: Written, clipOf: (id: string) => Element | null | undefined, clips: Box[][]): boolean {
  if (NOT_READ.some((n) => el.hasAttribute(n))) return false;
  const fill = attr(el, 'fill');
  if (fill) {
    const c = colourOf(fill);
    if (c === undefined) return false;
    look.fill = c;
    if (c) written.fill = c;
  }
  for (const [name, key] of [['fill-opacity', 'fillOpacity'], ['stroke-opacity', 'strokeOpacity'], ['opacity', 'opacity']] as const) {
    const v = attr(el, name);
    if (v === undefined) continue;
    look[key] = parseFloat(v);
    if (Number.isNaN(look[key])) return false;
  }
  const width = attr(el, 'stroke-width');
  if (width !== undefined) {
    const w = Math.abs(parseFloat(width));
    if (Number.isNaN(w)) return false;
    if (w !== look.width) written.width = w;
    look.width = w;
  }
  const stroke = attr(el, 'stroke');
  if (stroke) {
    const c = colourOf(stroke);
    if (c === undefined) return false;
    look.stroke = c;
    if (c) written.stroke = c;
  }
  const cap = attr(el, 'stroke-linecap');
  if (cap) {
    if (!CAPS.has(cap)) return false;
    if (cap !== look.cap) written.cap = cap;
    look.cap = cap;
  }
  const join = attr(el, 'stroke-linejoin');
  if (join) {
    if (!JOINS.has(join)) return false;
    if (join !== look.join) written.join = join;
    look.join = join;
  }
  const dash = attr(el, 'stroke-dasharray');
  if (dash) {
    const phase = parseInt(attr(el, 'stroke-dashoffset') ?? '0', 10);
    if (Number.isNaN(phase)) return false;
    const lengths = floats(dash);
    // A pattern of zeros only is a solid line, as svg2pdf writes it.
    written.dash = { lengths: lengths.length > 0 && lengths.every((v) => v === 0) ? [] : lengths, phase };
  }
  const miter = attr(el, 'stroke-miterlimit');
  if (miter !== undefined) {
    const m = parseFloat(miter);
    if (Number.isNaN(m)) return false;
    if (m !== look.miter) written.miter = m;
    look.miter = m;
  }
  const rule = attr(el, 'fill-rule');
  if (rule) look.evenOdd = rule === 'evenodd';
  // Opacity goes into the page as a graphics state holding what is under 1; the other part keeps what an ancestor set.
  const f = look.fillOpacity * look.opacity;
  const s = look.strokeOpacity * look.opacity;
  if (f < 1) written.fillAlpha = f;
  if (s < 1) written.strokeAlpha = s;
  const clip = attr(el, 'clip-path');
  if (clip && clip !== 'none') {
    const id = IRI.exec(clip)?.[1];
    const node = id === undefined ? null : clipOf(id);
    // undefined: the id is not one element's alone. null: no such element, and svg2pdf clips nothing.
    if (node === undefined) return false;
    if (node) {
      const boxes = clipBoxes(node);
      if (!boxes) return false;
      clips.push(boxes);
    }
  }
  return true;
}

const KINDS = new Set(['path', 'polyline', 'polygon', 'line']);

/** How the element is drawn, or null when svg2pdf draws it. */
function planOf(el: Element, sheet: Element, clipOf: (id: string) => Element | null | undefined): Plan | null {
  const kind = el.localName.toLowerCase();
  if (!KINDS.has(kind) || el.children.length > 0) return null;
  if (MARKERS.some((n) => el.hasAttribute(n))) return null;
  const chain: Element[] = [el];
  for (let up = el.parentElement; up; up = up.parentElement) {
    chain.unshift(up);
    if (up === sheet) break;
    if (up.localName.toLowerCase() !== 'g') return null;
  }
  if (chain[0] !== sheet) return null;
  const look: Look = { fill: [0, 0, 0], stroke: null, width: 1, cap: 'butt', join: 'miter', miter: 4, opacity: 1, fillOpacity: 1, strokeOpacity: 1, evenOdd: false };
  const written: Written = {};
  const clips: Box[][] = [];
  for (const node of chain) if (!take(node, look, written, clipOf, clips)) return null;
  if (kind === 'path' && walkPath(attr(el, 'd') ?? '', null) < 0) return null;
  if (kind === 'line' && !['x1', 'y1', 'x2', 'y2'].every((n) => Number.isFinite(parseFloat(attr(el, n) ?? '0')))) return null;
  // A line is never filled.
  const fills = kind !== 'line' && look.fill !== null;
  const strokes = look.stroke !== null && look.width !== 0;
  const paint: Paint = fills && strokes ? (look.evenOdd ? 'B*' : 'B') : fills ? (look.evenOdd ? 'f*' : 'f') : strokes ? 'S' : 'n';
  return { kind: kind as Plan['kind'], written, paint, clips, stroked: look.stroke !== null };
}

/** The matrix svg2pdf takes the sheet's own units to the page with: its view box fitted to `w` by `h`, centred. */
function sheetMatrix(doc: jsPDF, sheet: Element, w: number, h: number): Matrix {
  const box = sheet.getAttribute('viewBox');
  if (!box) return doc.Matrix(1, 0, 0, 1, 0, 0);
  const [bx, by, bw, bh] = floats(box);
  const scale = Math.min(w / bw, h / bh);
  const tx = -bx * scale + (w - bw * scale) / 2;
  const ty = -by * scale + (h - bh * scale) / 2;
  return doc.matrixMult(doc.Matrix(scale, 0, 0, scale, 0, 0), doc.Matrix(1, 0, 0, 1, tx, ty));
}

/** One element, written as svg2pdf writes it: its graphics state saved, its clips, what its ancestors and it set, the matrix, the path, the paint. */
function drawOne(doc: jsPDF, el: Element, plan: Plan, matrix: Matrix): void {
  const { written } = plan;
  doc.saveGraphicsState();
  for (const boxes of plan.clips) {
    doc.setCurrentTransformationMatrix(matrix);
    const clip = new PathContent(doc, 'matrix');
    for (const b of boxes) {
      clip.point(b.x, b.y, 'm');
      clip.point(b.x + b.w, b.y, 'l');
      clip.point(b.x + b.w, b.y + b.h, 'l');
      clip.point(b.x, b.y + b.h, 'l');
      clip.push('h');
    }
    clip.push('W');
    clip.push('n');
    clip.flush();
    // The clip stays; the matrix is taken back, as svg2pdf does.
    doc.setCurrentTransformationMatrix(matrix.inversed());
  }
  if (written.fillAlpha !== undefined || written.strokeAlpha !== undefined) {
    doc.setGState(doc.GState({ ...(written.fillAlpha !== undefined ? { opacity: written.fillAlpha } : {}), ...(written.strokeAlpha !== undefined ? { 'stroke-opacity': written.strokeAlpha } : {}) }));
  }
  if (written.fill) doc.setFillColor(written.fill[0], written.fill[1], written.fill[2]);
  if (written.width !== undefined) doc.setLineWidth(written.width);
  if (written.stroke) doc.setDrawColor(written.stroke[0], written.stroke[1], written.stroke[2]);
  if (written.cap !== undefined) doc.setLineCap(written.cap);
  if (written.join !== undefined) doc.setLineJoin(written.join);
  if (written.dash) doc.setLineDashPattern(written.dash.lengths, written.dash.phase);
  if (written.miter !== undefined) doc.setLineMiterLimit(written.miter);
  const path = new PathContent(doc, 'matrix');
  let drawn = false;
  // The matrix goes in before the first point, and not at all for an element with nothing to draw.
  const first = () => {
    if (drawn) return;
    drawn = true;
    doc.setCurrentTransformationMatrix(matrix);
  };
  const to: Sink = {
    point(x, y, op) { first(); path.point(x, y, op); },
    push(line) { first(); path.push(line); },
  };
  if (plan.kind === 'path') walkPath(attr(el, 'd') ?? '', to);
  else if (plan.kind === 'line') {
    const [x1, y1, x2, y2] = ['x1', 'y1', 'x2', 'y2'].map((n) => parseFloat(attr(el, n) ?? '0'));
    // svg2pdf draws no line that has no stroke colour, and none whose four numbers are all zero.
    if (plan.stroked && (x1 || x2 || y1 || y2)) {
      to.point(x1, y1, 'm');
      to.point(x2, y2, 'l');
    }
  } else walkPoints(attr(el, 'points') ?? '', plan.kind === 'polygon', to);
  if (drawn) path.push(plan.paint);
  path.flush();
  doc.restoreGraphicsState();
}

/** The sheet's line work: which of its elements go straight to the page, and the drawing of them. */
export function lineWork(sheet: SVGSVGElement): LineWork {
  const plans = new Map<Element, Plan | null>();
  // A style sheet, a fitting or overflow rule, or a view box that is not four numbers: svg2pdf reads the whole sheet.
  const box = sheet.getAttribute('viewBox');
  const whole = box ? floats(box) : null;
  const plain = sheet.querySelector('style') === null && !sheet.hasAttribute('preserveAspectRatio') && !sheet.hasAttribute('overflow')
    && (whole === null || (whole.length === 4 && whole[2] > 0 && whole[3] > 0));
  let ids: Map<string, Element | undefined> | null = null;
  const clipOf = (id: string): Element | null | undefined => {
    if (!ids) {
      ids = new Map();
      // An id two elements carry is no one's: which of them svg2pdf takes depends on what else is in the run.
      for (const el of Array.from(sheet.querySelectorAll('[id]'))) ids.set(el.id, ids.has(el.id) ? undefined : el);
    }
    return ids.has(id) ? ids.get(id) : null;
  };
  const planFor = (el: Element): Plan | null => {
    let plan = plans.get(el);
    if (plan === undefined) {
      plan = plain ? planOf(el, sheet, clipOf) : null;
      plans.set(el, plan);
    }
    return plan;
  };
  return {
    holds: (el) => planFor(el) !== null,
    draw(doc, els, w, h) {
      // The frame svg2pdf draws a whole SVG in: jsPDF's matrix mode, its own defaults (width 1, black fill), the page as the outer clip.
      doc.advancedAPI();
      doc.saveGraphicsState();
      doc.setCurrentTransformationMatrix(doc.Matrix(1, 0, 0, 1, 0, 0));
      doc.setLineWidth(1);
      doc.setFillColor(0, 0, 0);
      doc.saveGraphicsState();
      doc.setCurrentTransformationMatrix(doc.unitMatrix);
      doc.rect(0, 0, w, h, null).clip().discardPath();
      const matrix = sheetMatrix(doc, sheet, w, h);
      for (const el of els) {
        const plan = planFor(el);
        if (!plan) throw new Error('An element that is not line work was sent straight to the PDF page.');
        drawOne(doc, el, plan, matrix);
      }
      doc.restoreGraphicsState();
      doc.restoreGraphicsState();
      doc.compatAPI();
    },
  };
}
