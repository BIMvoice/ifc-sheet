/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The lines of a site's terrain (IfcSite) in a plan: the outline of its surface, holes included, and its real breaks in
 * slope. Never the edges its surface is cut up along.
 *
 * An element's outline is otherwise asked of each of its meshes on its own, and a site often comes as several solids or
 * patches that together are one ground: AC20-FZK-Haus's is four mitred slabs round the house, whose seams drew as four
 * diagonal strokes from its corners. So all the meshes of one site are read as one surface, welded by position, and where
 * two patches meet along a side they split differently, the side is no rim either (`rim-overlap.ts`).
 *
 * A terrain is the largest mesh of a model: nothing here passes its triangles as arguments (`push(...faces)` threw a
 * RangeError from about 14,000 seen triangles).
 */

import type { MeshData } from '@ifc-lite/geometry';
import { makeEntityKey } from './types.js';
import type { Bounds2D, DrawingLine, EdgeData, EntityKey, SectionPlaneConfig, Vec3 } from './types.js';
import type { EdgeExtractor } from './edge-extractor.js';
import { getViewDirectionForPlane, type ProjectionBandDepths } from './projection-bands.js';
import { boundsEmpty, boundsExtendLine, vec3, vec3Cross, vec3Dot, vec3Lerp, vec3Normalize, vec3Sub } from './math.js';
import { weldIndices } from './mesh-weld.js';
import { windingSign } from './mesh-winding.js';
import { withOwnSurfaceDepth } from './outline-depth.js';
import { rimPieces } from './rim-overlap.js';

/** How far a face must turn from edge-on to count as seen, as the silhouette test's deadband. */
const FACING_EPSILON = 1e-4;

/** Whether `ifcType` is a site's (IfcSite), however the name is cased: the one rule for every place that asks. */
export function isSiteType(ifcType: string | undefined | null): boolean {
  return ifcType?.toUpperCase() === 'IFCSITE';
}

/** Whether an element of `ifcType` is drawn on `plane` by `terrainOutlineLines`: a site, in a plan. */
export function isPlanTerrain(ifcType: string | undefined | null, plane: SectionPlaneConfig): boolean {
  return plane.axis === 'y' && !plane.customPlane && isSiteType(ifcType);
}

/**
 * The box the hidden-line raster of `plane` is laid over: that of `lines` without a plan's terrain. The raster has a
 * fixed count of pixels, and a 400 m plot round a 20 m house left the house 0.4 m pixels. A sample outside the raster
 * reads as seen (`rasterPixel`), so the ground beyond the building is drawn, and within the box it hides and is hidden
 * as before. With nothing but terrain to measure, the box of every line.
 */
export function hiddenLineBounds(lines: readonly DrawingLine[], plane: SectionPlaneConfig): Bounds2D {
  let bounds = boundsEmpty(), all = boundsEmpty();
  for (const line of lines) {
    all = boundsExtendLine(all, line.line);
    if (!isPlanTerrain(line.ifcType, plane)) bounds = boundsExtendLine(bounds, line.line);
  }
  return bounds.max.x > bounds.min.x && bounds.max.y > bounds.min.y ? bounds : all;
}

/**
 * The projection lines of the sites among `meshes` seen in the plan `plane`: none for any other element or plane.
 * A fold is drawn where `extractor` calls an edge a crease, the rule of every other mesh.
 */
export function terrainOutlineLines(
  extractor: EdgeExtractor, meshes: readonly MeshData[], plane: SectionPlaneConfig, bands: ProjectionBandDepths,
): DrawingLine[] {
  const sites = new Map<EntityKey, MeshData[]>();
  for (const mesh of meshes) {
    if (!isPlanTerrain(mesh.ifcType, plane)) continue;
    const key = makeEntityKey(mesh.modelIndex ?? 0, mesh.expressId);
    const held = sites.get(key);
    if (held) held.push(mesh); else sites.set(key, [mesh]);
  }
  const view = vec3Normalize(getViewDirectionForPlane(plane));
  let lines: DrawingLine[] = [];
  for (const parts of sites.values()) lines = lines.concat(siteLines(extractor, parts, plane, bands, view));
  return lines;
}

/** An edge of the welded surface: its two vertices, the normals of the faces on it, and the third vertex of the first. */
interface SurfaceEdge { a: number; b: number; third: number; normals: Vec3[] }

function siteLines(
  extractor: EdgeExtractor, parts: readonly MeshData[], plane: SectionPlaneConfig, bands: ProjectionBandDepths, view: Vec3,
): DrawingLine[] {
  // The seen faces of every part, in one buffer about the first part's origin (which keeps f32 precision).
  const base = parts[0].origin ?? [0, 0, 0];
  const points: number[] = [];
  for (const part of parts) appendSeenFaces(points, part, base, view);
  if (points.length === 0) return [];
  const positions = Float32Array.from(points);
  const count = positions.length / 3;
  const indices = Uint32Array.from({ length: count }, (_, i) => i);
  const welded = weldIndices(positions, indices);

  const edges = new Map<number, SurfaceEdge>();
  for (let t = 0; t < welded.length; t += 3) {
    const normal = towardViewer(faceNormal(positions, t, t + 1, t + 2), view);
    for (let e = 0; e < 3; e++) {
      const i = welded[t + e], j = welded[t + ((e + 1) % 3)];
      if (i === j) continue;
      const a = Math.min(i, j), b = Math.max(i, j);
      const key = a * count + b;
      const edge = edges.get(key);
      if (edge) edge.normals.push(normal); else edges.set(key, { a, b, third: welded[t + ((e + 2) % 3)], normals: [normal] });
    }
  }

  // One face: the rim of the surface, but for where another rim edge's face goes on from it. Two: a break in slope, or nothing.
  const local = (i: number): Vec3 => vec3(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]);
  const at = (i: number): Vec3 => vec3(positions[i * 3] + base[0], positions[i * 3 + 1] + base[1], positions[i * 3 + 2] + base[2]);
  const all = Array.from(edges.values());
  const rim = all.filter((edge) => edge.normals.length === 1);
  const kept = rimPieces(rim.map((edge) => ({ a: local(edge.a), b: local(edge.b), inside: local(edge.third) })), view);
  const { expressId, ifcType, modelIndex } = parts[0];
  const drawn: EdgeData[] = [];
  const draw = (v0: Vec3, v1: Vec3, first: Vec3, second: Vec3 | null): void => {
    const angle = second ? Math.acos(Math.max(-1, Math.min(1, vec3Dot(first, second)))) : 0;
    if (second && !extractor.isCrease(angle)) return;
    drawn.push({
      v0, v1, face0Normal: first, face1Normal: second, dihedralAngle: angle,
      type: second ? 'crease' : 'boundary', entityId: expressId, ifcType: ifcType ?? 'IfcSite', modelIndex: modelIndex ?? 0,
    });
  };
  let r = 0;
  for (const edge of all) {
    const v0 = at(edge.a), v1 = at(edge.b);
    if (edge.normals.length > 1) { draw(v0, v1, edge.normals[0], edge.normals[1]); continue; }
    for (const piece of kept[r++]) {
      const facing = piece.facing === undefined ? null : rim[piece.facing].normals[0];
      draw(piece.from === 0 ? v0 : vec3Lerp(v0, v1, piece.from), piece.to === 1 ? v1 : vec3Lerp(v0, v1, piece.to), edge.normals[0], facing);
    }
  }
  // Each line takes the depth of the site's own surface by it, so its own slopes never hide it (`outline-depth.ts`).
  const whole: MeshData = { ...parts[0], positions, indices, origin: [base[0], base[1], base[2]] };
  return withOwnSurfaceDepth(extractor.edgesToProjectionLines(drawn, plane, bands), plane, whole);
}

/**
 * Append to `out` the corners (x, y, z each, relative to `base`) of the triangles of `mesh` that show along `view`. Of a
 * closed solid, the faces turned to the viewer: its underside is not the ground. Of an open surface, whose winding says
 * nothing, every face not edge-on.
 */
function appendSeenFaces(out: number[], mesh: MeshData, base: readonly number[], view: Vec3): void {
  const { positions, indices } = mesh;
  const origin = mesh.origin ?? [0, 0, 0];
  const welded = weldIndices(positions, indices);
  const vertices = Math.floor(positions.length / 3);
  const uses = new Map<number, number>();
  for (let t = 0; t + 2 < welded.length; t += 3) {
    for (let e = 0; e < 3; e++) {
      const i = welded[t + e], j = welded[t + ((e + 1) % 3)];
      const key = Math.min(i, j) * vertices + Math.max(i, j);
      uses.set(key, (uses.get(key) ?? 0) + 1);
    }
  }
  let closed = true;
  for (const n of uses.values()) if (n < 2) { closed = false; break; }
  const sign = closed ? windingSign(positions, welded) : 1;
  for (let t = 0; t + 2 < welded.length; t += 3) {
    const toward = -sign * vec3Dot(faceNormal(positions, welded[t], welded[t + 1], welded[t + 2]), view);
    if (closed ? toward <= FACING_EPSILON : Math.abs(toward) <= FACING_EPSILON) continue;
    for (let e = 0; e < 3; e++) {
      const v = welded[t + e] * 3;
      for (let k = 0; k < 3; k++) out.push(positions[v + k] + origin[k] - base[k]);
    }
  }
}

function faceNormal(positions: Float32Array, i: number, j: number, k: number): Vec3 {
  const at = (v: number) => vec3(positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]);
  const a = at(i);
  return vec3Normalize(vec3Cross(vec3Sub(at(j), a), vec3Sub(at(k), a)));
}

const towardViewer = (n: Vec3, view: Vec3): Vec3 => (vec3Dot(n, view) > 0 ? vec3(-n.x, -n.y, -n.z) : n);
