/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A plan shows overhead only what helps reading it: the outline of the roof above, its eaves and ridges, and the
 * significant beams. It does not show every rafter. AC20-FZK-Haus's attic plan drew its 42 rafters and three purlins
 * member by member as dashed lines above the cut, 306 of them, and the plan underneath was lost in the dashes.
 *
 * When a plan draws a roof above its cut (the dashed outline of `drawingWithRoofOutline`, or the dashed part of a roof
 * the cut passes through), the dashed lines of the roof's framing are left out. Roof framing is an `IfcMember` or
 * `IfcBeam` of a roof piece that reaches above the cut:
 *  - by relation: aggregated into an `IfcRoof` (IfcRelAggregates, any depth: the roof elements `roofIdsOf` reads);
 *  - by geometry, only where that relation is missing: at the centre of its footprint, its top is within a roof piece
 *    (an `IfcRoof`, or what `roofIdsOf` reads that is not framing, such as an `IfcSlab` ROOF) or just under its underside
 *    (`UNDER_ROOF`, a purlin under the rafters).
 * A beam under the roof's underside (a downstand beam over an opening, a floor beam under a pitched roof) keeps its
 * dashed line, and so does every cut line and every solid line of a member. The framing is not part of the roof outline
 * either: the outline is of what covers the roof.
 *
 * The app (`useDrawingGeneration`) and the engine (`view-drawings.ts`) both draw a plan's overhead roof through
 * `drawingWithOverheadRoof`, so they draw the same roof.
 */

import type { Drawing2D, SectionPlaneConfig } from '@ifc-lite/drawing-2d';
import type { MeshData } from '@ifc-lite/geometry';
import type { MeshOutlineProvider } from './mesh-outline-provider.js';
import { drawingWithRoofOutline, isDownwardPlan, overheadRoofsOf } from './roof-overhead.js';

/** How far under a roof piece's underside a framing member's top may be and still frame it (metres): a purlin under the rafters. */
const UNDER_ROOF = 0.35;

/** Whether an element of `ifcType` can be roof framing: an `IfcMember` or an `IfcBeam`, or a standard case of one. */
export function isFramingType(ifcType: string | undefined): boolean {
  return /^IFC(MEMBER|BEAM)(STANDARDCASE)?$/.test((ifcType ?? '').toUpperCase());
}

const isRoofBody = (ifcType: string | undefined): boolean => (ifcType ?? '').toUpperCase() === 'IFCROOF';
const keyOf = (modelIndex: number | undefined, entityId: number): string => `${modelIndex ?? 0}:${entityId}`;

interface Box { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }
/** An element's meshes and the box around them (world metres, Y up). */
interface Element { meshes: MeshData[]; box: Box }

function grow(b: Box, mesh: MeshData): void {
  const [ox, oy, oz] = mesh.origin ?? [0, 0, 0];
  const p = mesh.positions;
  for (let i = 0; i + 2 < p.length; i += 3) {
    const x = p[i] + ox, y = p[i + 1] + oy, z = p[i + 2] + oz;
    if (x < b.x0) b.x0 = x;
    if (x > b.x1) b.x1 = x;
    if (y < b.y0) b.y0 = y;
    if (y > b.y1) b.y1 = y;
    if (z < b.z0) b.z0 = z;
    if (z > b.z1) b.z1 = z;
  }
}

function elementsOf(meshes: readonly MeshData[], keep: (mesh: MeshData) => boolean): Map<string, Element> {
  const out = new Map<string, Element>();
  for (const mesh of meshes) {
    if (!keep(mesh) || mesh.positions.length < 3) continue;
    const key = keyOf(mesh.modelIndex, mesh.expressId);
    let e = out.get(key);
    if (!e) {
      e = { meshes: [], box: { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, z0: Infinity, z1: -Infinity } };
      out.set(key, e);
    }
    e.meshes.push(mesh);
    grow(e.box, mesh);
  }
  return out;
}

/** The lowest and highest heights of `meshes` on the vertical through `(x, z)`; null where none passes over it. */
function spanAt(meshes: readonly MeshData[], x: number, z: number): { lo: number; hi: number } | null {
  let lo = Infinity, hi = -Infinity;
  for (const mesh of meshes) {
    const [ox, oy, oz] = mesh.origin ?? [0, 0, 0];
    const p = mesh.positions, t = mesh.indices;
    for (let i = 0; i + 2 < t.length; i += 3) {
      const a = t[i] * 3, b = t[i + 1] * 3, c = t[i + 2] * 3;
      const ax = p[a] + ox, az = p[a + 2] + oz, bx = p[b] + ox, bz = p[b + 2] + oz, cx = p[c] + ox, cz = p[c + 2] + oz;
      const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(det) < 1e-12) continue; // seen edge-on from above
      const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det;
      const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det;
      if (u < -1e-9 || v < -1e-9 || u + v > 1 + 1e-9) continue;
      const y = u * p[a + 1] + v * p[b + 1] + (1 - u - v) * p[c + 1] + oy;
      if (y < lo) lo = y;
      if (y > hi) hi = y;
    }
  }
  return lo <= hi ? { lo, hi } : null;
}

/**
 * Whether the framing member `m` frames the roof piece `roof`: at the centre of its footprint, its top is within the
 * roof piece, or under its underside by no more than `UNDER_ROOF`.
 */
function framesRoof(m: Element, roof: Element): boolean {
  const x = (m.box.x0 + m.box.x1) / 2, z = (m.box.z0 + m.box.z1) / 2;
  const r = roof.box;
  if (x < r.x0 || x > r.x1 || z < r.z0 || z > r.z1 || m.box.y1 < r.y0 - UNDER_ROOF || m.box.y0 > r.y1) return false;
  const top = spanAt(m.meshes, x, z)?.hi;
  if (top === undefined) return false;
  const span = spanAt(roof.meshes, x, z);
  return span !== null && top >= span.lo - UNDER_ROOF && top <= span.hi;
}

/** The roof framing among a plan's meshes and the roof pieces it frames, each element by `modelIndex:expressId`. */
export interface RoofFraming {
  /** The pieces that cover the roof: an `IfcRoof`, or a roof element (`isRoof`) that is not framing. */
  coverings: ReadonlySet<string>;
  /** The framing members of the roof pieces that reach above the cut, and which rule found each: `relation` (aggregated into an `IfcRoof`) or `geometry`. */
  members: ReadonlyMap<string, 'relation' | 'geometry'>;
}

/**
 * The framing of the roof pieces among `meshes` that reach above `cut` (a downward plan's cut height, world metres). `isRoof` tells a
 * roof element (`roofIdsOf`). By relation first, by geometry where the relation is missing.
 */
export function roofFramingOf(meshes: readonly MeshData[], isRoof: (mesh: MeshData) => boolean, cut = -Infinity): RoofFraming {
  const coverings = elementsOf(meshes, (m) => !isFramingType(m.ifcType) && (isRoofBody(m.ifcType) || isRoof(m)));
  const members = new Map<string, 'relation' | 'geometry'>();
  if (coverings.size === 0) return { coverings: new Set(), members };
  // Only a roof that reaches above the cut is overhead, and its framing with it (a purlin under the cut, under the roof).
  const roofs = [...coverings.values()].filter((roof) => roof.box.y1 > cut);
  if (roofs.length === 0) return { coverings: new Set(coverings.keys()), members };
  for (const [key, member] of elementsOf(meshes, (m) => isFramingType(m.ifcType))) {
    if (member.meshes.some(isRoof)) members.set(key, 'relation');
    else if (roofs.some((roof) => framesRoof(member, roof))) members.set(key, 'geometry');
  }
  return { coverings: new Set(coverings.keys()), members };
}

const isOverhead = (l: Drawing2D['lines'][number]): boolean => l.category !== 'cut' && l.visibility === 'hidden';

/**
 * `drawing` without the dashed lines of the roof framing `framing` (`roofFramingOf`), when it draws a roof covering above
 * its cut. The drawing itself when it draws none, or no framing.
 */
export function drawingWithoutRoofFraming(drawing: Drawing2D, framing: RoofFraming): Drawing2D {
  if (framing.members.size === 0) return drawing;
  const drawsRoof = drawing.lines.some((l) => isOverhead(l) && framing.coverings.has(keyOf(l.modelIndex, l.entityId)));
  if (!drawsRoof) return drawing;
  const lines = drawing.lines.filter((l) => !(isOverhead(l) && framing.members.has(keyOf(l.modelIndex, l.entityId))));
  return lines.length === drawing.lines.length ? drawing : { ...drawing, lines };
}

/**
 * A downward plan's roof above its cut, as a drafter draws it: the dashed outline of what covers it (`drawingWithRoofOutline`,
 * without its framing) and none of the framing's dashed lines (`drawingWithoutRoofFraming`). Any other view as it is.
 */
export function drawingWithOverheadRoof(
  drawing: Drawing2D, meshes: readonly MeshData[], plane: SectionPlaneConfig, isRoof: (mesh: MeshData) => boolean, outline?: MeshOutlineProvider,
): Drawing2D {
  if (!isDownwardPlan(plane)) return drawing;
  const outlined = drawingWithRoofOutline(drawing, overheadRoofsOf(meshes, plane, (m) => isRoof(m) && !isFramingType(m.ifcType), outline));
  return drawingWithoutRoofFraming(outlined, roofFramingOf(meshes, isRoof, plane.position));
}
