/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The doors and windows an elevation shows, read from the model. An elevation cuts nothing and its drawing carries no polygon for a
 * window (they are drawn as symbols), so a detail of one finds its openings in the elements' meshes: the outline of each opening is the
 * box its body fills in the view's drawing space, which is where its sill and head stand. Only an opening on the viewer's side of the
 * building is kept, and of two that overlap in the view the nearer one.
 */

import type { MeshData } from '@ifc-lite/geometry';
import type { Pt } from '../draft-types.js';
import { drawingProjector, viewNormal, type DrawingPlane } from '../drawing-frame.js';
import { boxOf } from './outline.js';
import type { PartKind, PlanPart } from './types.js';

const OPENING = /^IFC(DOOR|WINDOW)(?!TYPE|STYLE)/i;

/** Two openings whose boxes overlap by more than this (metres) stand in front of one another. */
const OVERLAP = 0.01;

interface Found { part: PlanPart; depth: number }

/** The openings of `meshes` as the elevation `plane` sees them: one part per element, its ring the box of its body. `taken` are the elements already read. */
export function elevationOpenings(meshes: readonly MeshData[], plane: DrawingPlane, taken: ReadonlySet<number>): PlanPart[] {
  const cardinal = { ...plane, customPlane: undefined };
  const project = drawingProjector(cardinal);
  const n = viewNormal(cardinal);
  const bodies = new Map<number, { kind: PartKind; pts: Pt[]; near: number; far: number }>();
  let lo = Infinity, hi = -Infinity;
  for (const mesh of meshes) {
    const [ox, oy, oz] = mesh.origin ?? [0, 0, 0];
    const p = mesh.positions;
    const opening = mesh.ifcType !== undefined && OPENING.test(mesh.ifcType) && !taken.has(mesh.expressId) && (mesh.geometryClass ?? 0) !== 2;
    const entry = opening ? bodies.get(mesh.expressId) ?? { kind: /^IFCDOOR/i.test(mesh.ifcType ?? '') ? 'door' as const : 'window' as const, pts: [], near: -Infinity, far: Infinity } : null;
    for (let i = 0; i + 2 < p.length; i += 3) {
      const [x, y, z] = [ox + p[i], oy + p[i + 1], oz + p[i + 2]];
      const d = x * n.x + y * n.y + z * n.z;
      lo = Math.min(lo, d);
      hi = Math.max(hi, d);
      if (entry) { entry.pts.push(project(x, y, z)); entry.near = Math.max(entry.near, d); entry.far = Math.min(entry.far, d); }
    }
    if (entry) bodies.set(mesh.expressId, entry);
  }
  // The half of the building toward the viewer: what lies behind its middle is seen through the walls, not on the elevation.
  const middle = (lo + hi) / 2;
  // An opening seen edge-on (in a wall that runs along the view's direction) is wider in depth than across: it is not on this elevation.
  const found: Found[] = [...bodies].flatMap(([id, b]) => {
    const box = boxOf(b.pts);
    if (b.pts.length === 0 || b.near < middle || box.x1 - box.x0 < b.near - b.far) return [];
    return [{ depth: b.near, part: { id, kind: b.kind, rings: [[{ x: box.x0, y: box.y0 }, { x: box.x1, y: box.y0 }, { x: box.x1, y: box.y1 }, { x: box.x0, y: box.y1 }]] } }];
  });
  const overlaps = (a: PlanPart, b: PlanPart) => {
    const [p, q] = [boxOf(a.rings[0]), boxOf(b.rings[0])];
    return p.x0 + OVERLAP < q.x1 && q.x0 + OVERLAP < p.x1 && p.y0 + OVERLAP < q.y1 && q.y0 + OVERLAP < p.y1;
  };
  return found.filter((f) => !found.some((g) => g !== f && overlaps(f.part, g.part) && (g.depth > f.depth || (g.depth === f.depth && g.part.id < f.part.id)))).map((f) => f.part);
}
