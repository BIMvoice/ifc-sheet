/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The panes of the windows in an elevation or section (#980): the regions of glass a view can fill or hatch.
 *
 * Where a pane comes from. A window with a joinery type has its lights from its symbol (`elevationSymbol`: the sash's inner outline, an
 * arched head included). A window without one has its glass from the IFC itself: the parts of its mesh the model's surface style makes
 * translucent (the style's transparency, which the geometry carries as the mesh colour's alpha), each part joined at its shared corners
 * into one pane and drawn as the outline of its projected corners. Measured on the sample models, that is every window of the FZK house
 * (11 of 11), Office_A (69 of 69) and the Bonsai two-storey house (5 of 5), and 67 of the 259 windows of Schependomlaan; none of them names
 * its glass in a material, so a material name is not read. A window with neither (no type and no translucent part) gets no pane: its
 * measured one-light symbol is a guess at the glass, not what the model says.
 *
 * Hidden parts stay hidden: a pane is cut to what lies in front of it (a balcony slab, a canopy), by sampling the drawing's depth at
 * the pane's points, so the fill never shows through a nearer element.
 */

import type { SectionPlaneConfig } from '@ifc-lite/drawing-2d';
import { boxFinder } from './box-finder.js';
import { MeshView } from './mesh-view.js';
import type { MeshData } from '@ifc-lite/geometry';
import type { DraftShape } from './draft-types.js';
import { worldToDrawing } from './drawing-frame.js';
import { clipPolygon } from './clip.js';
import { notSurface } from './surface-fills.js';

type Pt = { x: number; y: number };
type V3 = { x: number; y: number; z: number };

/** Panes smaller than this (square metres of drawing) are slivers: a glass seen edge-on, or a speck. */
const MIN_PANE_AREA = 1e-3;
/** The depth (metres) a thing must lie in front of a pane to hide it: closer is the pane's own wall, reveal or frame. */
export const IN_FRONT = 0.02;
/** Sample spacing on a pane (metres), and the most samples one pane is given. */
const STEP = 0.04;
const MAX_SAMPLES = 2500;

export const areaOf = (ring: readonly Pt[]): number => {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; sum += a.x * b.y - b.x * a.y; }
  return sum / 2;
};

/** The convex hull of `points`, counter-clockwise. */
export function hull(points: readonly Pt[]): Pt[] {
  const pts = [...points].sort((p, q) => p.x - q.x || p.y - q.y);
  if (pts.length < 3) return pts;
  const cross = (o: Pt, a: Pt, b: Pt) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (list: readonly Pt[]): Pt[] => {
    const out: Pt[] = [];
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(pts), ...half([...pts].reverse())];
}

const closedShape = (pts: Pt[]): DraftShape => ({ type: 'polyline', pts, closed: true });

/** A mesh the model's style makes translucent: the glass of a window. */
export const isGlassMesh = (mesh: Pick<MeshData, 'color'>): boolean => (mesh.color?.[3] ?? 1) < 0.99;

/** The panes of the translucent parts of one window's meshes, as closed shapes in the drawing's frame. */
export function glassPanes(meshes: readonly MeshData[], plane: SectionPlaneConfig): DraftShape[] {
  const out: DraftShape[] = [];
  for (const mesh of meshes) {
    if (!isGlassMesh(mesh)) continue;
    const { positions, indices, origin } = mesh;
    const n = positions.length / 3;
    // Corners at one place are one: a mesh that repeats a corner per triangle still joins into one pane.
    const slot = new Map<string, number>();
    const parent: number[] = [];
    const find = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
    const idOf = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      const key = `${Math.round(positions[i * 3] * 1000)},${Math.round(positions[i * 3 + 1] * 1000)},${Math.round(positions[i * 3 + 2] * 1000)}`;
      let s = slot.get(key);
      if (s === undefined) { s = parent.length; parent.push(s); slot.set(key, s); }
      idOf[i] = s;
    }
    for (let t = 0; t + 2 < indices.length; t += 3) {
      const a = find(idOf[indices[t]]), b = find(idOf[indices[t + 1]]), c = find(idOf[indices[t + 2]]);
      parent[b] = a; parent[find(c)] = find(a);
    }
    const groups = new Map<number, Pt[]>();
    const seen = new Set<number>();
    for (let t = 0; t < indices.length; t++) {
      const v = indices[t];
      if (seen.has(v)) continue;
      seen.add(v);
      const world: V3 = { x: positions[v * 3] + (origin?.[0] ?? 0), y: positions[v * 3 + 1] + (origin?.[1] ?? 0), z: positions[v * 3 + 2] + (origin?.[2] ?? 0) };
      const root = find(idOf[v]);
      (groups.get(root) ?? groups.set(root, []).get(root)!).push(worldToDrawing(plane, world));
    }
    for (const pts of groups.values()) {
      const ring = hull(pts);
      if (ring.length >= 3 && areaOf(ring) >= MIN_PANE_AREA) out.push(closedShape(ring));
    }
  }
  return out;
}

/** What lies in front of the windows: the triangles of the drawing's meshes with their view depths, kept where a pane's box is. */
export interface Occluders {
  /** 13 numbers a triangle: corner x, y ×3, depth ×3, then the box (min x, min y, max x, max y). */
  tri: Float64Array;
  count: number;
  /** The expressId of each triangle. */
  owner: Int32Array;
  plane: SectionPlaneConfig;
}

export const STRIDE = 13;
export type Box = { x0: number; y0: number; x1: number; y1: number };
export const boxOfShapes = (shapes: readonly DraftShape[]): Box | null => {
  let b: Box | null = null;
  for (const s of shapes) {
    if (s.type !== 'polyline') continue;
    for (const p of s.pts) b = b ? { x0: Math.min(b.x0, p.x), y0: Math.min(b.y0, p.y), x1: Math.max(b.x1, p.x), y1: Math.max(b.y1, p.y) } : { x0: p.x, y0: p.y, x1: p.x, y1: p.y };
  }
  return b;
};

/**
 * The triangles of `meshes` that could cover a pane of `boxes` (drawing frame): not a class that is no surface, not glass, not hidden
 * (`shown`); with `withGlass`, glass hides what lies behind it (a door seen through a window). A triangle wholly in front of the view plane is cut away by it and hides nothing.
 * `view` is the caller's, when it asks more than once about the same meshes in one call (`mesh-view.ts`): a mesh is then measured once.
 */
export function occluders(meshes: readonly MeshData[], plane: SectionPlaneConfig, boxes: readonly Box[], shown: (mesh: MeshData) => boolean, withGlass = false, view?: MeshView): Occluders {
  let tri = new Float64Array(STRIDE * 4096);
  let owner = new Int32Array(4096);
  let count = 0;
  // Asked for every mesh and every triangle: through a grid of the boxes, not through every box (`box-finder.ts`).
  const meetsBox = boxFinder(boxes);
  // A view of another plane has another drawing's numbers: never read.
  const seen = view && view.plane === plane ? view : new MeshView(plane);
  for (const mesh of meshes) {
    if ((!withGlass && isGlassMesh(mesh)) || (mesh.geometryClass ?? 0) === 2 || (mesh.ifcType && notSurface(mesh.ifcType)) || !shown(mesh)) continue;
    const { positions, indices } = mesh;
    if (!positions || !indices) continue; // a mesh without geometry hides nothing
    // Its box in the view, measured once: a mesh that reaches no box is left out before its corners are projected again.
    const known = seen.boxOf(mesh);
    if (known && !meetsBox(known.x0, known.y0, known.x1, known.y1)) continue;
    const box = seen.project(mesh);
    if (!known && !meetsBox(box.x0, box.y0, box.x1, box.y1)) continue;
    const { px, py, pd } = seen;
    const corners = box.count;
    for (let t = 0; t + 2 < indices.length; t += 3) {
      const a = indices[t], b = indices[t + 1], c = indices[t + 2];
      // An index that names no corner of this mesh: no triangle (the arrays are longer than the mesh, and hold another's corners past it).
      if (!(a < corners && b < corners && c < corners)) continue;
      const d2 = Math.max(pd[a], pd[b], pd[c]);
      if (d2 < 0) continue;
      const x0 = Math.min(px[a], px[b], px[c]), x1 = Math.max(px[a], px[b], px[c]), y0 = Math.min(py[a], py[b], py[c]), y1 = Math.max(py[a], py[b], py[c]);
      if (!meetsBox(x0, y0, x1, y1)) continue;
      if (count === owner.length) {
        const bigger = new Float64Array(tri.length * 2); bigger.set(tri); tri = bigger;
        const more = new Int32Array(owner.length * 2); more.set(owner); owner = more;
      }
      const o = count * STRIDE;
      tri[o] = px[a]; tri[o + 1] = py[a]; tri[o + 2] = px[b]; tri[o + 3] = py[b]; tri[o + 4] = px[c]; tri[o + 5] = py[c];
      tri[o + 6] = pd[a]; tri[o + 7] = pd[b]; tri[o + 8] = pd[c];
      tri[o + 9] = x0; tri[o + 10] = y0; tri[o + 11] = x1; tri[o + 12] = y1;
      owner[count++] = mesh.expressId;
    }
  }
  return { tri, count, owner, plane };
}

/** Whether (x, y) is inside `ring` (even-odd). */
function inside(ring: readonly Pt[], x: number, y: number): boolean {
  let on = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) on = !on;
  }
  return on;
}

/** The offsets in `occ.tri` of the triangles not of `self` whose box meets `box` and that come nearer than `limit` somewhere. */
export function nearTriangles(occ: Occluders, box: Box, self: number, limit: number): number[] {
  const near: number[] = [];
  for (let t = 0; t < occ.count; t++) {
    const o = t * STRIDE;
    if (occ.owner[t] === self || occ.tri[o + 9] > box.x1 || occ.tri[o + 11] < box.x0 || occ.tri[o + 10] > box.y1 || occ.tri[o + 12] < box.y0) continue;
    if (Math.min(occ.tri[o + 6], occ.tri[o + 7], occ.tri[o + 8]) < limit) near.push(o);
  }
  return near;
}

/** Whether one of the `near` triangles (`nearTriangles`) covers (x, y) at a view depth in front of the view plane and nearer than `limit`. */
export function coveredAt(occ: Occluders, near: readonly number[], x: number, y: number, limit: number): boolean {
  const T = occ.tri;
  for (const o of near) {
    if (x < T[o + 9] || x > T[o + 11] || y < T[o + 10] || y > T[o + 12]) continue;
    const ax = T[o], ay = T[o + 1], bx = T[o + 2], by = T[o + 3], cx = T[o + 4], cy = T[o + 5];
    const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(det) < 1e-12) continue;
    const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / det;
    const v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / det;
    const w = 1 - u - v;
    if (u < 0 || v < 0 || w < 0) continue;
    const d = u * T[o + 6] + v * T[o + 7] + w * T[o + 8];
    if (d >= 0 && d < limit) return true;
  }
  return false;
}

/**
 * `panes` (closed shapes of one window, drawing frame) cut to what nothing hides. `depth` is the window's own nearest view depth and `self`
 * its expressId. A pane nothing covers is returned as it is; a covered one keeps the rectangles of its sampled cells that are free, each cut
 * to the pane's outline; a pane that is wholly covered is left out.
 */
export function visiblePanes(panes: readonly DraftShape[], depth: number, self: number, occ: Occluders): DraftShape[] {
  const out: DraftShape[] = [];
  const limit = depth - IN_FRONT;
  for (const shape of panes) {
    if (shape.type !== 'polyline') continue;
    const ring = shape.pts;
    const box = boxOfShapes([shape]);
    if (!box) continue;
    const near = nearTriangles(occ, box, self, limit);
    if (near.length === 0) { out.push(shape); continue; }
    const covered = (x: number, y: number): boolean => coveredAt(occ, near, x, y, limit);
    const w = box.x1 - box.x0, h = box.y1 - box.y0;
    const step = Math.max(STEP, Math.sqrt((w * h) / MAX_SAMPLES));
    const nx = Math.max(1, Math.ceil(w / step)), ny = Math.max(1, Math.ceil(h / step));
    const sx = w / nx, sy = h / ny;
    // Rows of free cells, joined into runs; a run is kept only where its cell's centre is inside the pane.
    const rows: { x0: number; x1: number }[][] = [];
    let blocked = 0, total = 0;
    for (let j = 0; j < ny; j++) {
      const row: { x0: number; x1: number }[] = [];
      let start = -1;
      for (let i = 0; i <= nx; i++) {
        const x = box.x0 + (i + 0.5) * sx, y = box.y0 + (j + 0.5) * sy;
        const free = i < nx && inside(ring, x, y) && !covered(x, y);
        if (i < nx && inside(ring, x, y)) { total++; if (!free) blocked++; }
        if (free && start < 0) start = i;
        if (!free && start >= 0) { row.push({ x0: box.x0 + start * sx, x1: box.x0 + i * sx }); start = -1; }
      }
      rows.push(row);
    }
    if (blocked === 0) { out.push(shape); continue; }
    if (blocked === total) continue;
    // Equal runs of neighbouring rows are one rectangle.
    const open: { x0: number; x1: number; j0: number }[] = [];
    const rects: Box[] = [];
    for (let j = 0; j <= ny; j++) {
      const row = j < ny ? rows[j] : [];
      for (let k = open.length - 1; k >= 0; k--) {
        const r = open[k];
        if (!row.some((q) => q.x0 === r.x0 && q.x1 === r.x1)) { rects.push({ x0: r.x0, y0: box.y0 + r.j0 * sy, x1: r.x1, y1: box.y0 + j * sy }); open.splice(k, 1); }
      }
      for (const q of row) if (!open.some((r) => r.x0 === q.x0 && r.x1 === q.x1)) open.push({ ...q, j0: j });
    }
    for (const r of rects) {
      // Cut to the pane's outline, as the rectangle is only as exact as the sampling.
      const piece = clipPolygon(ring, { x: r.x0, y: r.y0, w: r.x1 - r.x0, h: r.y1 - r.y0 });
      if (piece.length >= 3 && areaOf(piece) >= 1e-6) out.push(closedShape(piece));
    }
  }
  return out;
}
