/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A hatch made from the model's cut faces (#985, #988): the joined walls of a plan in one click, or every cut face of one material,
 * as ONE hatch whose loops are the union of those faces (holes kept: the room inside four walls stays white), so it reads as one
 * continuous hatch. The hatch records what it was made from (`HatchSource`: the elements' GlobalIds, the mode, the material), so a
 * new version of the model rebuilds its loops from the cut faces those elements have now (`rebuildCutHatch`).
 *
 * "Joined" is connection through shared faces: two cut faces of the same category (walls with walls, slabs with slabs) whose
 * outlines touch or cross, and every face of an element reached. A wall does not reach the slab it stands on, nor a window in it.
 * Pure: the app gives the faces of the drawing in front, the command line those of a headless drawing.
 */

import { segmentGrid, splits, unionFaces, type Face, type Seg } from './cut-join.js';
import type { Pt } from './hatch-pt.js';
import { VIEW_CATEGORY_CLASSES } from './view-templates.js';

/** What the hatch tool fills on a click: the closed area there (as always), the joined cut elements there, or every cut face of the material there. */
export const HATCH_SCOPES = ['area', 'joined', 'material'] as const;
export type HatchScope = (typeof HATCH_SCOPES)[number];

/** A cut face of a drawing as a hatch reads it: its element's GlobalId, its IFC class, its IfcMaterial's name (null: none) and its rings. */
export interface CutFace {
  guid: string;
  ifcType: string;
  material: string | null;
  outer: Pt[];
  holes: Pt[][];
}

/** What a hatch was made from: one element's face (`element`), the joined elements (`joined`) or a material's faces (`material`). */
export interface HatchSource {
  mode: 'element' | 'joined' | 'material';
  guids: string[];
  material?: string;
}

/** The params a hatch keeps its source in. GlobalIds hold no comma (IFC base64: 0-9 A-Z a-z _ $). */
export const HATCH_FROM_PARAM = 'hatchFrom';
export const HATCH_OF_PARAM = 'hatchOf';
export const HATCH_MATERIAL_PARAM = 'hatchMaterial';

/** The params that record `source` on a hatch. */
export function hatchSourceParams(source: HatchSource): Record<string, string> {
  return {
    [HATCH_FROM_PARAM]: source.mode,
    [HATCH_OF_PARAM]: source.guids.join(','),
    ...(source.material ? { [HATCH_MATERIAL_PARAM]: source.material } : {}),
  };
}

/** The source a hatch's params record, or null for a hatch drawn in a closed area (and every hatch saved before #988). */
export function hatchSourceOf(params: Readonly<Record<string, unknown>>): HatchSource | null {
  const mode = params[HATCH_FROM_PARAM];
  const of = params[HATCH_OF_PARAM];
  if ((mode !== 'element' && mode !== 'joined' && mode !== 'material') || typeof of !== 'string') return null;
  const guids = of.split(',').filter(Boolean);
  const material = params[HATCH_MATERIAL_PARAM];
  if (guids.length === 0 && mode !== 'material') return null;
  return { mode, guids, ...(typeof material === 'string' && material ? { material } : {}) };
}

/** A drawing's cut polygon, as far as a hatch reads it. */
export interface CutPolygonLike {
  polygon: { outer: Pt[]; holes: Pt[][] };
  entityId: number;
  ifcType: string;
}

/** The cut faces of a drawing: `guidOf` names each element (one without a GlobalId cannot be followed and is left out), `materialOf` each face's IfcMaterial. */
export function cutFacesOf<P extends CutPolygonLike>(polygons: readonly P[], guidOf: (entityId: number) => string | null, materialOf: (p: P) => string | null): CutFace[] {
  const guids = new Map<number, string | null>();
  const out: CutFace[] = [];
  for (const p of polygons) {
    if (!guids.has(p.entityId)) guids.set(p.entityId, guidOf(p.entityId));
    const guid = guids.get(p.entityId);
    if (guid) out.push({ guid, ifcType: p.ifcType ?? '', material: materialOf(p), outer: p.polygon.outer, holes: p.polygon.holes });
  }
  return out;
}

const CATEGORY_OF = new Map<string, string>(VIEW_CATEGORY_CLASSES.flatMap((c) => c.classes.map((k) => [k.toUpperCase(), c.id] as const)));
/** What a face joins with: its category (walls, slabs...), else its own class. */
const categoryOf = (f: CutFace): string => CATEGORY_OF.get(f.ifcType.toUpperCase()) ?? f.ifcType.toUpperCase();
const sameMaterial = (a: string | null | undefined, b: string | null | undefined): boolean => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

function insideRing(p: Pt, ring: readonly Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i];
    const b = ring[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
const ringArea = (ring: readonly Pt[]): number => Math.abs(ring.reduce((s, p, i) => { const q = ring[(i + 1) % ring.length]; return s + p.x * q.y - q.x * p.y; }, 0) / 2);

/** The categories a hatch is drawn over: a wall, slab, roof or column wins over the finish or the window it holds. */
const STRUCTURE = new Set(['walls', 'slabs', 'roofs', 'columns']);

/** How far beside a wall, slab, roof or column a click still means it (drawing units, metres): a finish band cut beside it is thinner. */
export const STRUCTURE_REACH = 0.05;

function distanceToRing(p: Pt, ring: readonly Pt[]): number {
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const dx = b.x - a.x, dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
    best = Math.min(best, Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y));
  }
  return best;
}

/**
 * The face under `p`, or -1: of the faces that hold it (not in one of their holes) one of a wall, slab, roof or column first, then the
 * smallest. A wall's plaster is cut as a covering, a band a few millimetres thick beside it: a click on that band, within `reach` of
 * the wall, means the wall.
 */
export function cutFaceAt(p: Pt, faces: readonly CutFace[], reach = STRUCTURE_REACH): number {
  let best = -1;
  let bestRank = Infinity;
  faces.forEach((f, i) => {
    if (f.outer.length < 3 || !insideRing(p, f.outer) || f.holes.some((h) => insideRing(p, h))) return;
    const rank = (STRUCTURE.has(categoryOf(f)) ? 0 : 1e12) + ringArea(f.outer);
    if (rank < bestRank) { best = i; bestRank = rank; }
  });
  if (best < 0 || STRUCTURE.has(categoryOf(faces[best]))) return best;
  let near = -1;
  let nearest = reach;
  faces.forEach((f, i) => {
    if (f.outer.length < 3 || !STRUCTURE.has(categoryOf(f))) return;
    const d = distanceToRing(p, f.outer);
    if (d <= nearest) { near = i; nearest = d; }
  });
  return near >= 0 ? near : best;
}

/** The faces reached from `seeds` through outlines that touch or cross, within one category, and every face of an element reached. */
export function joinedCutFaces(faces: readonly CutFace[], seeds: readonly number[]): number[] {
  if (seeds.length === 0) return [];
  const parent = faces.map((_, i) => i);
  const root = (i: number): number => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  const join = (a: number, b: number) => { const ra = root(a), rb = root(b); if (ra !== rb) parent[ra] = rb; };
  const categories = faces.map(categoryOf);
  // Every face of one element belongs together (a layered wall's bands).
  const firstOf = new Map<string, number>();
  faces.forEach((f, i) => { const k = `${f.guid}|${categories[i]}`; const first = firstOf.get(k); if (first === undefined) firstOf.set(k, i); else join(i, first); });
  // Only the categories of the seeds can be reached: the rest of the drawing is not looked at.
  const wanted = new Set(seeds.map((s) => categories[s]));
  const edges: (Seg & { face: number })[] = [];
  faces.forEach((f, i) => {
    if (!wanted.has(categories[i])) return;
    for (const ring of [f.outer, ...f.holes]) ring.forEach((a, k) => edges.push({ a, b: ring[(k + 1) % ring.length], face: i }));
  });
  const near = segmentGrid(edges);
  for (const e of edges) {
    for (const o of near(e)) {
      if (o.face === e.face || categories[o.face] !== categories[e.face] || root(o.face) === root(e.face)) continue;
      if (splits(e.a, e.b, o.a, o.b).length > 0) join(e.face, o.face);
    }
  }
  const roots = new Set(seeds.map(root));
  return faces.flatMap((_, i) => (roots.has(root(i)) ? [i] : []));
}

/** The faces of `material` (compared without case), any category. */
export const materialCutFaces = (faces: readonly CutFace[], material: string): number[] =>
  faces.flatMap((f, i) => (sameMaterial(f.material, material) ? [i] : []));

/**
 * The loops of one hatch over `faces`: their union as outline and holes, one after the other (a hatch fills even-odd). When the
 * union cannot close its rings, the faces' own rings: faces that abut fill the same, only their shared edge shows.
 */
export function unionHatchLoops(faces: readonly CutFace[]): Pt[][] {
  const plain: Face[] = faces.filter((f) => f.outer.length >= 3).map((f) => ({ outer: f.outer, holes: f.holes }));
  const joined = plain.length > 1 ? unionFaces(plain) : plain;
  return (joined ?? plain).flatMap((f) => [f.outer.map((p) => ({ x: p.x, y: p.y })), ...f.holes.map((h) => h.map((p) => ({ x: p.x, y: p.y })))]);
}

/** A hatch over cut faces: its loops and the source it records. */
export interface CutHatch {
  loops: Pt[][];
  source: HatchSource;
}

const guidsOf = (faces: readonly CutFace[], picked: readonly number[]): string[] => [...new Set(picked.map((i) => faces[i].guid))].sort();

/**
 * The hatch a click at `p` makes over the cut faces of the drawing: the joined elements there, or every face of the material there.
 * Null when no cut face is under the point, or (material) the face there has no material.
 */
export function cutHatchAt(p: Pt, faces: readonly CutFace[], scope: Exclude<HatchScope, 'area'>): CutHatch | null {
  const at = cutFaceAt(p, faces);
  if (at < 0) return null;
  if (scope === 'material') {
    const material = faces[at].material;
    if (!material) return null;
    const picked = materialCutFaces(faces, material);
    return { loops: unionHatchLoops(picked.map((i) => faces[i])), source: { mode: 'material', guids: guidsOf(faces, picked), material } };
  }
  const picked = joinedCutFaces(faces, [at]);
  return { loops: unionHatchLoops(picked.map((i) => faces[i])), source: { mode: 'joined', guids: guidsOf(faces, picked) } };
}

/**
 * The source of a hatch the closed area at `p` made, when that area is one element's cut face (`regionOuter` the area's outline):
 * then the hatch follows that face. Null when the area is anything else (drafted lines, a room between walls).
 */
export function elementSourceAt(p: Pt, regionOuter: readonly Pt[], faces: readonly CutFace[]): HatchSource | null {
  const at = cutFaceAt(p, faces);
  if (at < 0) return null;
  const f = faces[at];
  const a = ringArea(f.outer);
  if (!(a > 0) || Math.abs(ringArea(regionOuter) - a) > a * 1e-6) return null;
  return { mode: 'element', guids: [f.guid], ...(f.material ? { material: f.material } : {}) };
}

/**
 * The hatch `source` makes over the faces a drawing has now (#988): the elements' faces (`element`: of the material it recorded),
 * the elements joined to the recorded ones now (`joined`), or every face of the material (`material`). Null when none of what it was
 * made from is cut any more: the hatch is kept where it was, and listed as having lost its elements.
 */
export function rebuildCutHatch(source: HatchSource, faces: readonly CutFace[]): CutHatch | null {
  const named = new Set(source.guids);
  const own = faces.flatMap((f, i) => (named.has(f.guid) ? [i] : []));
  if (source.mode === 'material') {
    if (!source.material) return null;
    const picked = materialCutFaces(faces, source.material);
    return picked.length === 0 ? null : { loops: unionHatchLoops(picked.map((i) => faces[i])), source: { ...source, guids: guidsOf(faces, picked) } };
  }
  if (own.length === 0) return null;
  if (source.mode === 'element') {
    const picked = source.material ? own.filter((i) => sameMaterial(faces[i].material, source.material)) : own;
    if (picked.length === 0) return null;
    return { loops: unionHatchLoops(picked.map((i) => faces[i])), source };
  }
  const picked = joinedCutFaces(faces, own);
  // An element it was made from that this drawing does not cut stays named: it is followed again when it comes back.
  const present = new Set(faces.map((f) => f.guid));
  const kept = source.guids.filter((g) => !present.has(g));
  return { loops: unionHatchLoops(picked.map((i) => faces[i])), source: { ...source, guids: [...new Set([...guidsOf(faces, picked), ...kept])].sort() } };
}

/** Whether `p` lies inside the even-odd region of `loops`. */
const inLoops = (p: Pt, loops: readonly (readonly Pt[])[]): boolean => loops.filter((l) => insideRing(p, l)).length % 2 === 1;

/**
 * The hatches reached from `seeds` through loops that touch, cross or lie one inside another (#984): the hatches drawn piece by piece
 * over walls that meet are one group. Each hatch is given by its loops; the answer is their indices, in order.
 */
export function touchingHatches(hatches: readonly (readonly (readonly Pt[])[])[], seeds: readonly number[]): number[] {
  if (seeds.length === 0) return [];
  const parent = hatches.map((_, i) => i);
  const root = (i: number): number => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  const join = (a: number, b: number) => { const ra = root(a), rb = root(b); if (ra !== rb) parent[ra] = rb; };
  const edges: (Seg & { face: number })[] = [];
  hatches.forEach((loops, i) => { for (const ring of loops) ring.forEach((a, k) => edges.push({ a, b: ring[(k + 1) % ring.length], face: i })); });
  const near = segmentGrid(edges);
  for (const e of edges) {
    for (const o of near(e)) if (o.face !== e.face && root(o.face) !== root(e.face) && splits(e.a, e.b, o.a, o.b).length > 0) join(e.face, o.face);
  }
  // One inside another without an edge in common: a hatch drawn over part of another.
  const boxes = hatches.map((loops) => {
    const pts = loops.flat();
    return { x0: Math.min(...pts.map((p) => p.x)), y0: Math.min(...pts.map((p) => p.y)), x1: Math.max(...pts.map((p) => p.x)), y1: Math.max(...pts.map((p) => p.y)) };
  });
  for (let i = 0; i < hatches.length; i++) {
    for (let j = i + 1; j < hatches.length; j++) {
      const a = boxes[i], b = boxes[j];
      if (root(i) === root(j) || a.x1 < b.x0 || b.x1 < a.x0 || a.y1 < b.y0 || b.y1 < a.y0) continue;
      const pi = hatches[i][0]?.[0], pj = hatches[j][0]?.[0];
      if ((pi && inLoops(pi, hatches[j])) || (pj && inLoops(pj, hatches[i]))) join(i, j);
    }
  }
  const roots = new Set(seeds.map(root));
  return hatches.flatMap((_, i) => (roots.has(root(i)) ? [i] : []));
}

/** A point inside the even-odd region of `loops` (beside an edge of its largest loop), or null for an empty one: where a hatch's material is read. */
export function pointInHatch(loops: readonly (readonly Pt[])[]): Pt | null {
  const outer = [...loops].sort((a, b) => ringArea(b) - ringArea(a))[0];
  if (!outer || outer.length < 3) return null;
  for (let i = 0; i < outer.length; i++) {
    const a = outer[i], b = outer[(i + 1) % outer.length];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 1e-9) continue;
    const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const step = Math.min(len / 4, 1e-3);
    for (const side of [1, -1]) {
      const p = { x: m.x - ((b.y - a.y) / len) * step * side, y: m.y + ((b.x - a.x) / len) * step * side };
      if (inLoops(p, loops)) return p;
    }
  }
  return null;
}

/** Whether two sets of loops are the same within `tol` (drawing units): a rebuild that changes nothing writes nothing. */
export function sameLoops(a: readonly (readonly Pt[])[], b: readonly (readonly Pt[])[], tol = 1e-6): boolean {
  if (a.length !== b.length) return false;
  return a.every((ring, i) => ring.length === b[i].length && ring.every((p, k) => Math.abs(p.x - b[i][k].x) <= tol && Math.abs(p.y - b[i][k].y) <= tol));
}
