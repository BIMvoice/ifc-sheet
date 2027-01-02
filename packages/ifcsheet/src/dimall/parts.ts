/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The parts DIMALL reads off a plan's generated drawing: the cut outlines of
 * walls, doors and windows, and of what can fill a gap between walls (columns,
 * cladding, mullions and panes), one entry per model element. This is the source of
 * every point DIMALL measures to, and its limit: only what the plan's cut
 * plane passes through is there (a window above the cut height, or a wall
 * lower than it, is not). A wall the cut meets only in part, a gable under its
 * roof, says how long it is.
 */

import type { Drawing2D } from '@ifc-lite/drawing-2d';
import type { MeshData } from '@ifc-lite/geometry';
import type { Pt } from '../draft-types.js';
import { drawingProjector, type DrawingPlane } from '../drawing-frame.js';
import { longerThanCut } from './cut-short.js';
import { elevationOpenings } from './elevation-openings.js';
import type { PartKind, PlanPart } from './types.js';

// A type (IfcWallType, IfcDoorStyle) is a template at the model's origin, not an element of the building.
const KIND: [RegExp, PartKind][] = [[/^IFC(WALL|CURTAINWALL)(?!TYPE)/i, 'wall'], [/^IFCDOOR(?!TYPE|STYLE)/i, 'door'], [/^IFCWINDOW(?!TYPE|STYLE)/i, 'window'], [/^IFC(COLUMN|COVERING|MEMBER|PLATE)(?!TYPE)/i, 'filler']];

export function kindOfClass(ifcType: string): PartKind | null {
  return KIND.find(([re]) => re.test(ifcType))?.[1] ?? null;
}

/** The elements a detail dimensions through their thickness (`detail.ts`): slabs and roofs, besides the walls. */
const BUILDUP: [RegExp, PartKind][] = [[/^IFCSLAB(?!TYPE)/i, 'slab'], [/^IFCROOF(?!TYPE)/i, 'roof']];

/** What the drawing's plane sees of a mesh: every vertex, projected as the cut outlines are. */
function bodyOf(mesh: MeshData, plane: DrawingPlane): Pt[] {
  const project = drawingProjector(plane);
  const [ox, oy, oz] = mesh.origin ?? [0, 0, 0];
  const p = mesh.positions;
  const out: Pt[] = [];
  for (let i = 0; i + 2 < p.length; i += 3) out.push(project(ox + p[i], oy + p[i + 1], oz + p[i + 2]));
  return out;
}

/** The walls, doors and windows the plan cuts, ordered by element id so the same drawing gives the same parts; a door or window carries its whole body when `meshes` are given, and so does a wall that is longer than its cut. */
export function planParts(drawing: Pick<Drawing2D, 'cutPolygons' | 'config'> & Partial<Pick<Drawing2D, 'projectionPolygons'>> | null | undefined, meshes: readonly MeshData[] = [], options: { detail?: boolean } = {}): PlanPart[] {
  const byId = new Map<number, PlanPart>();
  // A detail also reads the slabs and roofs the cut passes through, and the doors and windows an elevation shows (it cuts nothing).
  const polygons = options.detail ? [...drawing?.cutPolygons ?? [], ...(drawing?.cutPolygons?.some((p) => kindOfClass(p.ifcType) === 'window' || kindOfClass(p.ifcType) === 'door') ? [] : (drawing?.projectionPolygons ?? []).filter((p) => /^IFC(DOOR|WINDOW)(?!TYPE|STYLE)/i.test(p.ifcType)))] : drawing?.cutPolygons ?? [];
  for (const p of polygons) {
    const kind = kindOfClass(p.ifcType) ?? (options.detail ? BUILDUP.find(([re]) => re.test(p.ifcType))?.[1] ?? null : null);
    if (!kind || p.polygon.outer.length < 3) continue;
    const part = byId.get(p.entityId) ?? { id: p.entityId, kind, rings: [] };
    part.rings.push(p.polygon.outer.map((q) => ({ x: q.x, y: q.y })));
    byId.set(p.entityId, part);
  }
  const plane = drawing?.config?.plane;
  // An elevation cuts nothing and draws its windows as symbols: a detail of one reads its doors and windows from the model's meshes.
  if (options.detail && plane && plane.axis !== 'y' && (drawing?.cutPolygons?.length ?? 0) === 0) {
    for (const part of elevationOpenings(meshes, plane, new Set(byId.keys()))) byId.set(part.id, part);
  }
  if (plane) {
    const walls = new Map<number, Pt[]>();
    for (const mesh of meshes) {
      const part = byId.get(mesh.expressId);
      if (!part || part.kind === 'filler' || (mesh.geometryClass ?? 0) === 2 || (part.kind === 'wall' && plane.axis !== 'y')) continue;
      const body = bodyOf(mesh, { ...plane, customPlane: undefined });
      if (part.kind !== 'wall') (part.body ??= []).push(...body);
      else walls.set(part.id, [...(walls.get(part.id) ?? []), ...body]);
    }
    for (const [id, body] of walls) {
      const part = byId.get(id)!, whole = longerThanCut(part.rings, body);
      if (whole) part.body = whole;
    }
  }
  return [...byId.values()].sort((a, b) => a.id - b.id);
}
