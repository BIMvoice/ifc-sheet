/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * View depth along a mesh outline, read off the element's own surface.
 *
 * The Rust `meshOutline2d` contours are 2D only, so `outlineToProjectionLines`
 * can give each outline line no more than one scalar depth: the element's
 * nearest extent. For an element that runs deep into the view that is wrong
 * along most of its outline. On FZK-Haus the rafters run 5.5 m from eave to
 * ridge under the roof slab, yet every rafter line carried the eave's depth,
 * so the slab in front never hid them and the South and North elevations
 * showed some twenty vertical lines through the roof.
 *
 * This module gives each outline line the depth of its own element's nearest
 * surface under it, split where that surface changes, so the hidden-line
 * classifier can hide it behind what is really in front.
 *
 * # Never hidden by itself
 * The depth raster holds the element itself, sampled at pixel centres up to
 * 0.71 px from the line, and across a sloped face that is a nearer depth than
 * the face has on the line. So the depth taken here is a LOWER bound of the
 * element's own surface within `reach` (one raster pixel) of the line: each
 * face counts within `reach` of its edges, at its depth less its slope times
 * `reach` (never nearer than its nearest vertex), and between breakpoints the
 * line's linear depth stays at or in front of the nearest face. Lines can come
 * out slightly under-hidden; they cannot be hidden by their own element.
 *
 * A face seen edge-on fills no pixel, but its edges still bound how near the
 * element comes along the outline it lies on: a wall cut by a plan has no cap,
 * and its outline is as near as the top of its sides, the cut, not its foot.
 */

import type { MeshData } from '@ifc-lite/geometry';
import type { Bounds2D, DrawingLine, Line2D, SectionPlaneConfig } from './types.js';
import { EDGE, FaceGrid, SPAN, STRIDE, clipToEdge, clipToFace, projectMesh } from './face-grid.js';
import { clampToCut, simplify, withFallback, type Points } from './depth-points.js';
import { localDepth, type LocalSurface } from './local-surface.js';
import { getVertex } from './raster-core.js';
import { signedDepth } from './projection-bands.js';

/** Resolution (pixels on the longer side) of the generator's hidden-line raster. */
export const HIDDEN_LINE_RESOLUTION = 1024;

const T_EPS = 1e-9;
/** A curved line's depth is kept within this of its sampled own surface (metres) when its breakpoints are thinned. */
const NEAR_TOLERANCE = 5e-4;
/**
 * How far (in `reach`) from either end of a line a face that reaches no further along it is left out of its depth. Such a
 * face does not run beside the line; the line ends on it or by it. In an oblique elevation the reveal edge behind a window
 * ends on the head of the opening, and the wall face above the head is a pixel from its end and nearer: read off that
 * face, the edge's last pixel at each end came out in front of the window that hides the rest, two stubs at the window's
 * corners (#831). Left out, the end may lose part of a pixel to its own element instead. 1.5: a face edge crossing the
 * line at 45° reaches √2 `reach` along it.
 */
const END_REACH = 1.5;

interface OutlineSource {
  mesh: MeshData;
  plane: SectionPlaneConfig;
  /** The projected faces, built on first use for one raster pixel size. */
  built?: { faces: Float64Array; grid: FaceGrid; reach: number };
  /** For a line along a curved surface: the faces that form it, the only ones its depth is read from. */
  near?: LocalSurface;
  /** The view depth of the mesh's nearest vertex, worked out on first use (`nearestDepth`). */
  nearest?: number;
}

/** Lines `withOwnSurfaceDepth` was given, mapped to the mesh their depth is read from. */
const sources = new WeakMap<DrawingLine, OutlineSource>();

/**
 * The outline of a body several meshes are copies of (`body-outlines.ts`): its segments and, worked out once per
 * segment, the depth of the first mesh's own surface along it, as read and (`simple`) as it comes out simplified.
 */
export interface SharedOutline {
  readonly source: OutlineSource;
  readonly segments: readonly Line2D[];
  readonly depths: Points[];
  readonly simple: { points: Points; nearest: number }[];
}

/**
 * A line of a copy: segment `segment` of the body's outline, moved, and how much deeper than the body's first mesh the
 * copy stands. Where its depth comes from is a private field, not an entry in a `WeakMap` as in `sources`: hundreds of
 * thousands of those kept the collector busier than the lines' own depth (#913). A line spread from it has none.
 */
export class CopiedLine implements DrawingLine {
  readonly category = 'projection';
  readonly #outline: SharedOutline;
  readonly #segment: number;
  readonly #deeper: number;

  constructor(
    outline: SharedOutline, segment: number, deeper: number,
    readonly line: Line2D, readonly visibility: 'visible' | 'hidden', readonly depth: number,
    readonly entityId: number, readonly ifcType: string, readonly modelIndex: number,
  ) {
    this.#outline = outline;
    this.#segment = segment;
    this.#deeper = deeper;
  }

  static is(line: DrawingLine): line is CopiedLine { return #outline in line; }

  get source(): OutlineSource { return this.#outline.source; }

  /** The view depth of this copy's nearest vertex. */
  nearest(): number { return nearestDepth(this.#outline.source) + this.#deeper; }

  /** `depthAlong` for a copy: the body's depth along the segment, worked out for the first copy, as much deeper as this one stands. */
  depths(reach: number): Points {
    const { source, segments, depths, simple } = this.#outline;
    const i = this.#segment;
    const own = (depths[i] ??= surfaceDepths(source, reach, segments[i]));
    const whole = (simple[i] ??= { points: simplify(own), nearest: own.reduce((least, [, d]) => Math.min(least, d), Infinity) });
    // In front of the cut somewhere, or no face to read in places (a NaN): this copy's own cut and depth decide there.
    if (!(whole.nearest + this.#deeper >= 0)) return simplify(clampToCut(withFallback(this.#moved(own), this.depth)));
    return this.#moved(whole.points);
  }

  #moved(points: Points): Points { return points.map(([t, d]) => [t, d + this.#deeper]); }
}

/**
 * Remember `mesh` for each of `lines` (lines drawn from that mesh on `plane`), so `refineOutlineDepths` gives them the
 * depth of the element's own surface. The silhouette of a curved surface needs it as much as the Rust outline: a
 * column or a handrail is a tube, and its silhouette runs along the rim, behind the tube's own front by up to its radius within one raster
 * pixel, so the column of FZK's spiral stair was hidden by itself in Section A-A (#557).
 */
export function withOwnSurfaceDepth(lines: DrawingLine[], plane: SectionPlaneConfig, mesh: MeshData, near?: LocalSurface): DrawingLine[] {
  const source: OutlineSource = { mesh, plane, near };
  for (const line of lines) sources.set(line, source);
  return lines;
}

/** Model size of one pixel of the hidden-line raster over `bounds` (the larger of its two axes, as `buildDepthRaster` sizes it). */
export function rasterPixelSize(bounds: Bounds2D, resolution = HIDDEN_LINE_RESOLUTION): number {
  const w = bounds.max.x - bounds.min.x;
  const h = bounds.max.y - bounds.min.y;
  if (!(w > 0) || !(h > 0)) return 0;
  const width = w > h ? resolution : Math.max(1, Math.floor(resolution * (w / h)));
  const height = w > h ? Math.max(1, Math.floor(resolution / (w / h))) : resolution;
  return Math.max(w / Math.max(1, width - 1), h / Math.max(1, height - 1));
}

/**
 * Replace each outline line in `lines` by pieces whose `depth`/`depthEnd`
 * follow its element's own surface (see the module comment). `bounds` is the
 * hidden-line raster's extent. Lines from any other producer pass through,
 * and so does a curved line that `coveredByItself` says its own element
 * nowhere covers (`HiddenLineClassifier.coveredByItself`).
 */
export function refineOutlineDepths(
  lines: DrawingLine[], bounds: Bounds2D, coveredByItself?: (line: DrawingLine) => boolean, tick?: () => void,
  /** Whether a line reads hidden behind other elements all along at any depth of `floor` or more (`HiddenLineClassifier.hiddenAtOrBehind`). */
  hiddenAtOrBehind?: (line: DrawingLine, floor: number) => boolean,
): DrawingLine[] {
  const reach = rasterPixelSize(bounds);
  if (!(reach > 0)) return lines;
  const out: DrawingLine[] = [];
  for (const line of lines) {
    tick?.();
    const copy = CopiedLine.is(line) ? line : undefined;
    const source = copy?.source ?? sources.get(line);
    if (!source || (source.near && coveredByItself && !coveredByItself(line))) { out.push(line); continue; }
    // No piece of the line can come nearer than its element's nearest vertex, nor than its own depth where no face
    // meets it, nor than the cut: hidden behind other elements at that depth all along, it is hidden whatever depth its
    // own surface gives it, and passes through to be classified hidden as it is (#863).
    if (!source.near && hiddenAtOrBehind && hiddenAtOrBehind(line, Math.max(0, Math.min(line.depth, line.depthEnd ?? line.depth, copy ? copy.nearest() : nearestDepth(source))))) { out.push(line); continue; }
    const pieces = copy ? copy.depths(reach) : depthAlong(source, reach, line);
    const { start, end } = line.line;
    const at = (t: number) => (t === 0 ? start : t === 1 ? end : { x: start.x + (end.x - start.x) * t, y: start.y + (end.y - start.y) * t });
    for (let i = 0; i + 1 < pieces.length; i++) {
      const [t0, d0] = pieces[i];
      const [t1, d1] = pieces[i + 1];
      const piece: DrawingLine = { ...line, line: { start: at(t0), end: at(t1) }, depth: d0 };
      if (d1 !== d0) piece.depthEnd = d1; else delete piece.depthEnd;
      out.push(piece);
    }
  }
  return out;
}

/**
 * Scratch buffers for `depthAlong`, reused across lines: an outline line meets
 * hundreds of faces of its own element (every face within a raster pixel), so
 * a tuple per face and a fresh array per line made the collector a third of
 * the cost on ISSUE_068 (#557).
 */
let spanBuf = new Float64Array(5 * 256);
let tBuf = new Float64Array(3 * 256 + 2);

/** The depth of `source`'s own surface along `line`. */
function depthAlong(source: OutlineSource, reach: number, line: DrawingLine): Points {
  if (source.near) return simplify(clampToCut(localDepth(source.mesh, source.near, reach, line)), NEAR_TOLERANCE);
  return simplify(clampToCut(withFallback(surfaceDepths(source, reach, line.line), line.depth)));
}

/** The depth of `source`'s faces along the segment, neither clamped nor simplified; NaN where none meets it. */
function surfaceDepths(source: OutlineSource, reach: number, { start, end }: Line2D): Points {
  const ax = start.x, ay = start.y;
  const dx = end.x - ax, dy = end.y - ay;
  // A line longer than two end zones takes no depth from a face that reaches it only within one of them.
  const length = Math.hypot(dx, dy);
  const endZone = length > 2 * END_REACH * reach ? (END_REACH * reach) / length : -Infinity;

  // Each face near the line, nearest first: its t interval and its lowered depth alpha + beta·t, floored at its
  // nearest vertex. Once the faces taken put the whole line at or in front of the next face's nearest vertex, no face
  // left can bring any of it nearer (`coveredBy`): the rest still add their breakpoints, so the line is cut where it
  // was, but no depth is read off them.
  const { faces, grid } = facesOf(source, reach);
  const found = grid.query(Math.min(ax, ax + dx), Math.min(ay, ay + dy), Math.max(ax, ax + dx), Math.max(ay, ay + dy));
  const near = grid.found;
  if (spanBuf.length < found * 5) spanBuf = new Float64Array(found * 10);
  if (tBuf.length < found * 3 + 2) tBuf = new Float64Array(found * 6 + 2);
  const spans = spanBuf, ts = tBuf;
  let ns = 0, nt = 0;
  ts[nt++] = 0;
  ts[nt++] = 1;
  let taken = found;
  for (let i = 0, check = 4; i < found; i++) {
    const o = near[i] * STRIDE;
    const floor = faces[o + 10];
    if (taken === found && ns >= check * 5) {
      check *= 2;
      if (coveredBy(spans, ns, floor)) taken = i;
    }
    if (!(faces[o + 9] === EDGE ? clipToEdge(faces, o, ax, ay, dx, dy, reach) : clipToFace(faces, o, ax, ay, dx, dy, reach))) continue;
    const t0 = SPAN[0], t1 = SPAN[1], alpha = SPAN[2], beta = SPAN[3];
    if (t1 <= endZone || t0 >= 1 - endZone) continue; // only touches an end (`END_REACH`)
    if (i < taken) { spans[ns++] = t0; spans[ns++] = t1; spans[ns++] = alpha; spans[ns++] = beta; spans[ns++] = floor; }
    ts[nt++] = t0;
    ts[nt++] = t1;
    if (beta !== 0) {
      const kink = (floor - alpha) / beta;
      if (kink > t0 && kink < t1) ts[nt++] = kink;
    }
  }

  // Numeric order; no t is NaN, and +0 and -0 give the same point.
  const sorted = ts.subarray(0, nt).sort();
  const points: Points = [];
  // The depth at each t is the nearest of the spans over it. The t are read in order, so the spans are swept: each joins
  // the spans over t when t reaches its start and leaves when t passes its end, and a t reads only the spans over it, not
  // every span of the line (#863: a long outline over a finely meshed element met thousands, for each of thousands of t).
  // The nearest of the same spans is the same number in any order, so the depths are those of reading every span.
  const sweep = spanSweep(spans, ns);
  let next = 0, nActive = 0;
  const active = sweep.active;
  for (let i = 0; i < nt; i++) {
    const t = sorted[i];
    if (t < 0 || t > 1 || (points.length > 0 && t - points[points.length - 1][0] < T_EPS)) continue;
    while (next < sweep.count && !(t < sweep.start[next])) active[nActive++] = sweep.order[next++];
    let depth = Infinity;
    let kept = 0;
    for (let a = 0; a < nActive; a++) {
      const s = active[a];
      if (t > spans[s + 1] + T_EPS) continue; // past its end, and so past it for every later t
      active[kept++] = s;
      depth = Math.min(depth, Math.max(spans[s + 2] + spans[s + 3] * t, spans[s + 4]));
    }
    nActive = kept;
    points.push([t, Number.isFinite(depth) ? depth : NaN]);
  }
  if (points[points.length - 1][0] < 1) points[points.length - 1][0] = 1;
  return points;
}

let sweepStart = new Float64Array(256);
let sweepOrder = new Int32Array(256);
let sweepActive = new Int32Array(256);

/**
 * The spans (`[t0, t1, alpha, beta, floor]` each) by where they start to count, `t0 - T_EPS`, as offsets into `spans`. A
 * span whose start is NaN counts from the first t, as the test `t < NaN` that it replaces never skipped it.
 */
function spanSweep(spans: Float64Array, ns: number): { start: Float64Array; order: Int32Array; active: Int32Array; count: number } {
  const count = ns / 5;
  if (sweepOrder.length < count) { sweepStart = new Float64Array(count * 2); sweepOrder = new Int32Array(count * 2); sweepActive = new Int32Array(count * 2); }
  const order = sweepOrder.subarray(0, count);
  for (let k = 0; k < count; k++) order[k] = k * 5;
  const from = (s: number): number => { const v = spans[s] - T_EPS; return Number.isNaN(v) ? -Infinity : v; };
  order.sort((a, b) => from(a) - from(b));
  for (let k = 0; k < count; k++) sweepStart[k] = from(order[k]);
  return { start: sweepStart, order: sweepOrder, active: sweepActive, count };
}

let partBuf = new Float64Array(2 * 256);
let orderBuf = new Int32Array(256);

/**
 * Whether the spans (`[t0, t1, alpha, beta, floor]` each) put every t in [0, 1] at or in front of `level`: the parts
 * of each that are, sorted by where they start, leave no gap from 0 to 1.
 */
function coveredBy(spans: Float64Array, ns: number, level: number): boolean {
  if (orderBuf.length < ns / 5) { partBuf = new Float64Array((ns / 5) * 4); orderBuf = new Int32Array((ns / 5) * 2); }
  const parts = partBuf, order = orderBuf;
  let n = 0;
  for (let s = 0; s < ns; s += 5) {
    if (spans[s + 4] > level) continue;
    let t0 = spans[s], t1 = spans[s + 1];
    const alpha = spans[s + 2], beta = spans[s + 3];
    if (beta === 0) { if (alpha > level) continue; }
    else if (beta > 0) t1 = Math.min(t1, (level - alpha) / beta);
    else t0 = Math.max(t0, (level - alpha) / beta);
    if (!(t0 <= t1)) continue;
    parts[n * 2] = t0; parts[n * 2 + 1] = t1; order[n] = n; n++;
  }
  order.subarray(0, n).sort((p, q) => parts[p * 2] - parts[q * 2]);
  let reached = 0;
  for (let k = 0; k < n && reached < 1; k++) {
    const i = order[k];
    if (parts[i * 2] > reached) return false;
    reached = Math.max(reached, parts[i * 2 + 1]);
  }
  return reached >= 1;
}

/** The view depth of `source`'s nearest vertex: at or in front of the floor of every face `projectMesh` takes from it. */
function nearestDepth(source: OutlineSource): number {
  if (source.nearest !== undefined) return source.nearest;
  const { positions, indices, origin } = source.mesh;
  let nearest = Infinity;
  for (let i = 0; i < indices.length; i++) nearest = Math.min(nearest, -signedDepth(getVertex(positions, indices[i], origin), source.plane));
  source.nearest = nearest;
  return nearest;
}

/** Project the mesh's faces once per source, nearest first (`projectMesh`). */
function facesOf(source: OutlineSource, reach: number): { faces: Float64Array; grid: FaceGrid } {
  if (source.built && source.built.reach === reach) return source.built;
  const faces = projectMesh(source.mesh, source.plane);
  source.built = { faces, grid: new FaceGrid(faces, reach), reach };
  return source.built;
}
