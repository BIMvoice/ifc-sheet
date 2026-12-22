/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A roof seen above a plan's cut is drawn as a drafter draws it: one dashed outline of its whole footprint (the eaves
 * line), not the outline of every piece it is built of. A roof modelled as many slabs (a sample model's barrel roof is
 * 21 faceted `IfcSlab` ROOF pieces) otherwise drew each piece's outline and the seams between them, dashed: 133 lines
 * nobody could read.
 *
 * A roof is an `IfcRoof`, an element aggregated into one (IfcRelAggregates, at any depth), or an `IfcSlab` whose
 * PredefinedType is ROOF (`roofIdsOf`). Only a roof element wholly above the cut is redrawn this way: a piece the cut
 * passes through keeps its cut and its lines. The overhead pieces' own lines give way to the outline of the union of
 * their footprints; an `IfcRoof` body keeps the lines inside its own footprint (its ridges, hips and valleys, #490).
 *
 * The app (`useDrawingGeneration`) and the engine (`view-drawings.ts`) both call `drawingWithRoofOutline` (through `drawingWithOverheadRoof`, `roof-framing.ts`) on the
 * drawing as the generator gives it (before `turnDrawing`), so they draw the same roof.
 */

import type { Drawing2D, DrawingLine, SectionPlaneConfig } from '@ifc-lite/drawing-2d';
import type { MeshData } from '@ifc-lite/geometry';
import { RelationshipType } from '@ifc-lite/data';
import type { IfcDataStore } from '@ifc-lite/parser';
import { unionFaces, type Face, type Pt2 } from './cut-join.js';
import type { MeshOutlineProvider } from './mesh-outline-provider.js';
import { foldsBetween, topEdgesOf, type TopEdge } from './roof-ridges.js';
import { predefinedTypeReader } from './terrain.js';

const ROOF = 'IFCROOF';
const SLABS = ['IFCSLAB', 'IFCSLABSTANDARDCASE', 'IFCSLABELEMENTEDCASE'];
/** A mesh this large is outlined only by the Rust outline: its triangles are too many to unite one by one. */
const MAX_TRIANGLES = 600;
/** A triangle seen edge-on from above (a slab's side) covers nothing (square metres). */
const MIN_TRIANGLE_AREA = 1e-8;
/** How far inside its own footprint a line of an IfcRoof body must lie to be a crease rather than its outline (metres). */
const INSIDE = 2e-3;

const roofsByStore = new WeakMap<object, ReadonlySet<number>>();

/** The express ids of the roof elements of `store`: every IfcRoof and what is aggregated into one, and every IfcSlab ROOF. */
export function roofIdsOf(store: IfcDataStore): ReadonlySet<number> {
  const held = roofsByStore.get(store);
  if (held) return held;
  const ids = new Set<number>();
  const byType = store.entityIndex?.byType;
  const graph = store.relationships;
  if (byType) {
    const queue = [...(byType.get(ROOF) ?? [])];
    while (queue.length > 0) {
      const id = queue.pop() as number;
      if (ids.has(id)) continue; // a file's aggregation can loop
      ids.add(id);
      if (graph) queue.push(...graph.getRelated(id, RelationshipType.Aggregates, 'forward'));
    }
    const typeOf = predefinedTypeReader(store);
    for (const type of SLABS) {
      for (const id of byType.get(type) ?? []) if (typeOf(id)?.toUpperCase() === 'ROOF') ids.add(id);
    }
  }
  roofsByStore.set(store, ids);
  return ids;
}

/** The test `overheadRoofsOf` takes for the roof elements of `store` (`roofIdsOf`); without a store, only an IfcRoof mesh is a roof. */
export function roofTest(store: IfcDataStore | null | undefined): (mesh: MeshData) => boolean {
  const ids = store ? roofIdsOf(store) : null;
  return (mesh) => ids?.has(mesh.expressId) ?? false;
}

/** A roof element wholly above a plan's cut, with its footprint in the drawing's coordinates. */
export interface OverheadRoof {
  entityId: number;
  modelIndex: number;
  ifcType: string;
  /** The footprint, outlines counter-clockwise and holes clockwise. */
  faces: Face[];
  /** The boundary edges of its upper surface in world coordinates, where it may meet another piece (`roof-ridges.ts`). */
  topEdges: TopEdge[];
}

const keyOf = (modelIndex: number, entityId: number): string => `${modelIndex}:${entityId}`;
const isRoofBody = (ifcType: string): boolean => ifcType.toUpperCase() === ROOF;

/** Whether `plane` is a plan looking down on its cardinal axes, the only drawing whose overhead roof is outlined. */
export function isDownwardPlan(plane: SectionPlaneConfig): boolean {
  return plane.axis === 'y' && !plane.customPlane && !plane.flipped && plane.reflected !== true;
}

/** Whether every vertex of `mesh` is above the cut of the (downward) plan `plane`. */
function wholeAbove(mesh: MeshData, cut: number): boolean {
  const y0 = mesh.origin?.[1] ?? 0;
  const p = mesh.positions;
  if (p.length < 3) return false;
  for (let i = 1; i < p.length; i += 3) if (p[i] + y0 <= cut) return false;
  return true;
}

const signedArea = (ring: readonly Pt2[]): number => {
  let s = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    s += a.x * b.y - b.x * a.y;
  }
  return s / 2;
};
const wound = (ring: Pt2[], ccw: boolean): Pt2[] => ((signedArea(ring) > 0) === ccw ? ring : ring.reverse());

function insideRing(p: Pt2, ring: readonly Pt2[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Rings as faces: a ring inside an odd number of the others is a hole of the smallest outline holding it. */
export function facesOfRings(rings: readonly Pt2[][]): Face[] {
  const usable = rings.filter((r) => r.length >= 3 && Math.abs(signedArea(r)) > MIN_TRIANGLE_AREA);
  const depthOf = (r: Pt2[]) => usable.filter((o) => o !== r && insideRing(r[0], o)).length;
  const outers = usable.filter((r) => depthOf(r) % 2 === 0).map((r) => ({ outer: wound([...r], true), holes: [] as Pt2[][] }));
  for (const r of usable) {
    if (depthOf(r) % 2 === 0) continue;
    const holder = outers.filter((f) => insideRing(r[0], f.outer)).sort((a, b) => Math.abs(signedArea(a.outer)) - Math.abs(signedArea(b.outer)))[0];
    holder?.holes.push(wound([...r], false));
  }
  return outers;
}

/** The footprint of `mesh` seen from above, `(x, z)` as a downward plan projects (`projectTo2D` on `y`); null when it cannot be had. */
function footprintOf(mesh: MeshData, outline?: MeshOutlineProvider): Face[] | null {
  const traced = outline?.(mesh, 'y', false);
  if (traced && traced.contours.length > 0) {
    const rings = traced.contours.map((c) => {
      const ring: Pt2[] = [];
      for (let i = 0; i + 1 < c.length; i += 2) ring.push({ x: c[i], y: c[i + 1] });
      return ring;
    });
    const faces = facesOfRings(rings);
    if (faces.length > 0) return faces;
  }
  // No Rust outline (a build without it, a test): the union of the mesh's triangles seen from above.
  const triangles = mesh.indices.length / 3;
  if (triangles === 0 || triangles > MAX_TRIANGLES) return null;
  const [ox, , oz] = mesh.origin ?? [0, 0, 0];
  const p = mesh.positions;
  const at = (v: number): Pt2 => ({ x: p[v * 3] + ox, y: p[v * 3 + 2] + oz });
  const faces: Face[] = [];
  for (let t = 0; t < mesh.indices.length; t += 3) {
    const ring = [at(mesh.indices[t]), at(mesh.indices[t + 1]), at(mesh.indices[t + 2])];
    if (Math.abs(signedArea(ring)) > MIN_TRIANGLE_AREA) faces.push({ outer: wound(ring, true), holes: [] });
  }
  return faces.length === 0 ? null : unionFaces(faces);
}

/**
 * The roof elements among `meshes` that lie wholly above the cut of the downward plan `plane`, with their footprints
 * (`isRoof` tells a roof element, `roofIdsOf`; an `IfcRoof` mesh is one always). An element any of whose meshes reaches
 * the cut, or whose footprint cannot be had, is left out, and keeps its own lines.
 */
export function overheadRoofsOf(
  meshes: readonly MeshData[], plane: SectionPlaneConfig, isRoof: (mesh: MeshData) => boolean, outline?: MeshOutlineProvider,
): OverheadRoof[] {
  if (!isDownwardPlan(plane)) return [];
  const byElement = new Map<string, MeshData[]>();
  for (const mesh of meshes) {
    if (!isRoofBody(mesh.ifcType ?? '') && !isRoof(mesh)) continue;
    const key = keyOf(mesh.modelIndex ?? 0, mesh.expressId);
    const list = byElement.get(key);
    if (list) list.push(mesh); else byElement.set(key, [mesh]);
  }
  const roofs: OverheadRoof[] = [];
  for (const parts of byElement.values()) {
    if (!parts.every((m) => wholeAbove(m, plane.position))) continue;
    const pieces = parts.map((m) => footprintOf(m, outline));
    if (pieces.some((f) => f === null)) continue;
    const all = pieces.flat() as Face[];
    const faces = all.length > 1 ? unionFaces(all) : all;
    if (!faces || faces.length === 0) continue;
    const first = parts[0];
    roofs.push({ entityId: first.expressId, modelIndex: first.modelIndex ?? 0, ifcType: first.ifcType ?? 'IfcRoof', faces, topEdges: topEdgesOf(parts) });
  }
  return roofs;
}

/** Distance from `p` to the segment a→b. */
function toSegment(p: Pt2, a: Pt2, b: Pt2): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y);
}

const ringsOf = (faces: readonly Face[]): Pt2[][] => faces.flatMap((f) => [f.outer, ...f.holes]);
const toBoundary = (p: Pt2, faces: readonly Face[]): number =>
  Math.min(...ringsOf(faces).map((r) => Math.min(...r.map((a, i) => toSegment(p, a, r[(i + 1) % r.length])))));
const insideFaces = (p: Pt2, faces: readonly Face[]): boolean =>
  faces.some((f) => insideRing(p, f.outer) && !f.holes.some((h) => insideRing(p, h)));
const midpoint = (l: DrawingLine): Pt2 => ({ x: (l.line.start.x + l.line.end.x) / 2, y: (l.line.start.y + l.line.end.y) / 2 });

/**
 * `drawing` with the lines of the overhead roof elements `roofs` (`overheadRoofsOf`) replaced by the dashed outline of
 * their united footprint. An `IfcRoof` body keeps the lines well inside its own footprint: its ridges, hips and valleys.
 * Each outline segment belongs to the roof piece whose footprint edge it lies on. Where two pieces' upper surfaces meet
 * and fold (a ridge, a hip or a valley between the two slabs of a gable, `foldsBetween`), that line is drawn too, dashed
 * like the outline. The drawing itself when there is no
 * overhead roof the drawing draws, or the footprints do not unite.
 */
export function drawingWithRoofOutline(drawing: Drawing2D, overhead: readonly OverheadRoof[]): Drawing2D {
  // A roof the plan draws nothing of (above its overhead range) stays undrawn.
  const drawn = new Set(drawing.lines.map((l) => keyOf(l.modelIndex, l.entityId)));
  const roofs = overhead.filter((r) => drawn.has(keyOf(r.modelIndex, r.entityId)));
  if (roofs.length === 0) return drawing;
  const united = roofs.length > 1 ? unionFaces(roofs.flatMap((r) => r.faces)) : roofs[0].faces;
  if (!united || united.length === 0) return drawing;
  const byKey = new Map(roofs.map((r) => [keyOf(r.modelIndex, r.entityId), r]));
  const depthOf = new Map<OverheadRoof, number>();
  const kept: DrawingLine[] = [];
  for (const line of drawing.lines) {
    const roof = line.category === 'cut' ? undefined : byKey.get(keyOf(line.modelIndex, line.entityId));
    if (!roof) { kept.push(line); continue; }
    const depth = Math.min(line.depth, line.depthEnd ?? line.depth);
    depthOf.set(roof, Math.min(depthOf.get(roof) ?? depth, depth));
    const m = midpoint(line);
    if (isRoofBody(roof.ifcType) && insideFaces(m, roof.faces) && toBoundary(m, roof.faces) > INSIDE) kept.push(line);
  }
  const outline: DrawingLine[] = [];
  for (const ring of ringsOf(united)) {
    for (let i = 0; i < ring.length; i++) {
      const start = ring[i], end = ring[(i + 1) % ring.length];
      const m = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
      let owner = roofs[0], best = Infinity;
      for (const r of roofs) {
        const d = toBoundary(m, r.faces);
        if (d < best) { best = d; owner = r; }
      }
      outline.push({
        line: { start: { x: start.x, y: start.y }, end: { x: end.x, y: end.y } },
        category: 'projection', visibility: 'hidden',
        entityId: owner.entityId, ifcType: owner.ifcType, modelIndex: owner.modelIndex, depth: depthOf.get(owner) ?? 0,
      });
    }
  }
  for (const { piece, segment } of foldsBetween(roofs.map((r) => r.topEdges))) {
    const m = { x: (segment.start.x + segment.end.x) / 2, y: (segment.start.y + segment.end.y) / 2 };
    if (!insideFaces(m, united) || toBoundary(m, united) <= INSIDE) continue; // on the outline already
    const owner = roofs[piece];
    outline.push({
      line: { start: { ...segment.start }, end: { ...segment.end } },
      category: 'projection', visibility: 'hidden',
      entityId: owner.entityId, ifcType: owner.ifcType, modelIndex: owner.modelIndex, depth: depthOf.get(owner) ?? 0,
    });
  }
  return { ...drawing, lines: [...kept, ...outline] };
}
