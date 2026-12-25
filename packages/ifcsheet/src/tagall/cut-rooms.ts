/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The rooms a section or an elevation cuts (#677), read as a plan's are: from the spaces' own geometry, not from the drawing
 * (the viewer hides IfcSpace by default, so its section drawing holds no space). Each space is cut by the view's plane and the
 * cut outline, in the view's drawing coordinates, is where its tag stands, as the footprint is on a plan. The same engine
 * code finds the outline (`footprintOf`, which cuts at a height: the space's vertices are laid out as (drawing x, depth from
 * the plane, drawing y), so the plane is height 0). The area is the space's floor area, since a section's outline is a slice:
 * the model's quantities when it states them (`modelArea`), else the footprint read here. An exterior elevation's plane cuts
 * no room and gets none; an interior elevation's plane stands inside its room and does.
 */

import type { Drawing2D, SectionPlaneConfig } from '@ifc-lite/drawing-2d';
import type { Pt } from '../draft-types.js';
import { drawingToWorld, viewNormal, worldToDrawing, type Vec3 } from '../drawing-frame.js';
import { ringBounds, unionRect, type Rect } from '../labels/label-geometry.js';
import { footprintOf, ringArea, roomFootprints, type RoomOfPlan, type SpaceMesh } from './footprint.js';

type CutDrawing = Pick<Drawing2D, 'cutPolygons' | 'lines'>;
type Mesh = SpaceMesh & { expressId: number; ifcType?: string; origin?: readonly number[] };
type Box = ReturnType<typeof ringBounds>;

const spaceMeshes = (meshes: readonly Mesh[]): Map<number, Mesh[]> => {
  const out = new Map<number, Mesh[]>();
  for (const m of meshes) if (m.ifcType === 'IfcSpace') out.set(m.expressId, [...(out.get(m.expressId) ?? []), m]);
  return out;
};

/** The floor area of the space made of `parts`, square metres: its footprint at mid-height. Undefined when the mesh gives none. */
export function spaceFloorArea(parts: readonly Mesh[]): number | undefined {
  let low = Infinity, high = -Infinity;
  for (const m of parts) {
    for (let i = 1; i < m.positions.length; i += 3) {
      const y = m.positions[i] + (m.origin?.[1] ?? 0);
      low = Math.min(low, y);
      high = Math.max(high, y);
    }
  }
  if (!Number.isFinite(low)) return undefined;
  const ring = roomFootprints(parts, (low + high) / 2, low)[0]?.ring;
  return ring ? ringArea(ring) : undefined;
}

/** The outline in which `plane` cuts the space made of `parts`, in drawing coordinates; null when the plane does not go through it. */
function cutOutline(plane: SectionPlaneConfig, parts: readonly Mesh[]): Pt[] | null {
  const on = drawingToWorld(plane, { x: 0, y: 0 });
  const n = viewNormal(plane);
  const positions: number[] = [];
  const indices: number[] = [];
  for (const m of parts) {
    const base = positions.length / 3;
    for (let i = 0; i + 2 < m.positions.length; i += 3) {
      const w: Vec3 = { x: m.positions[i] + (m.origin?.[0] ?? 0), y: m.positions[i + 1] + (m.origin?.[1] ?? 0), z: m.positions[i + 2] + (m.origin?.[2] ?? 0) };
      const at = worldToDrawing(plane, w);
      positions.push(at.x, (w.x - on.x) * n.x + (w.y - on.y) * n.y + (w.z - on.z) * n.z, at.y);
    }
    for (let i = 0; i < m.indices.length; i++) indices.push(m.indices[i] + base);
  }
  const found = footprintOf({ positions, indices }, 0);
  return found?.at === 'cut' ? found.ring : null;
}

/** A line the drawing shows, as boxes along it (a long diagonal's own box would block half the room). */
function lineBoxes(a: Pt, b: Pt): Rect[] {
  const n = Math.min(200, Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.15)));
  return Array.from({ length: n }, (_, i) => {
    const p = { x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n }, q = { x: a.x + ((b.x - a.x) * (i + 1)) / n, y: a.y + ((b.y - a.y) * (i + 1)) / n };
    return { x0: Math.min(p.x, q.x), y0: Math.min(p.y, q.y), x1: Math.max(p.x, q.x), y1: Math.max(p.y, q.y) };
  });
}

const near = (a: Box, b: Box): boolean => a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 && b.y0 <= a.y1;

/** Each space the plane cuts, one per space, ordered by id, with the lines the drawing shows near it (a space the drawing happens to show is not one). */
export function roomsOfCut(plane: SectionPlaneConfig | undefined, drawing: CutDrawing | null | undefined, meshes: readonly Mesh[], guidOf: (renderId: number) => string | null): RoomOfPlan[] {
  if (!plane) return [];
  const spaces = spaceMeshes(meshes);
  const seen = (drawing?.lines ?? []).filter((l) => !spaces.has(l.entityId)).map((l) => ({ a: l.line.start, b: l.line.end, box: { x0: Math.min(l.line.start.x, l.line.end.x), y0: Math.min(l.line.start.y, l.line.end.y), x1: Math.max(l.line.start.x, l.line.end.x), y1: Math.max(l.line.start.y, l.line.end.y) } }));
  const all = drawing ? seen.map((l) => ({ a: l.a, b: l.b })) : [];
  const extent = unionRect([...seen.map((l) => l.box), ...(drawing?.cutPolygons ?? []).filter((p) => p.ifcType !== 'IfcSpace' && p.polygon.outer.length >= 3).map((p) => ringBounds(p.polygon.outer))]);
  const cut = [...spaces].sort((a, b) => a[0] - b[0]).flatMap(([renderId, parts]) => {
    const guid = guidOf(renderId);
    const ring = guid ? cutOutline(plane, parts) : null;
    return guid && ring ? [{ renderId, parts, guid, ring }] : [];
  });
  const outside = extent ? { bounds: extent, lines: all, rooms: cut.map((r) => r.ring) } : undefined;
  return cut.map(({ renderId, parts, guid, ring }) => {
    const box = ringBounds(ring);
    return { renderId, ring, at: 'cut' as const, guid, floorArea: spaceFloorArea(parts) ?? null, outside, preferClear: seen.filter((l) => near(l.box, box)).flatMap((l) => lineBoxes(l.a, l.b)) };
  });
}
