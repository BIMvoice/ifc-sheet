/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Edge Extractor - Extract feature edges from triangle meshes
 *
 * Identifies:
 * - Crease edges (sharp angles between adjacent faces)
 * - Boundary edges (mesh borders)
 * - Silhouette edges (contour edges for a given view direction)
 */

import type { MeshData } from '@ifc-lite/geometry';
import type { Vec3, EdgeData, DrawingLine, SectionPlaneConfig } from './types.js';
import {
  vec3,
  vec3Sub,
  vec3Cross,
  vec3Normalize,
  vec3Dot,
  vec3Lerp,
  EPSILON,
} from './math.js';

/**
 * Clip a segment to the depth window `[lo, hi]` in flip-adjusted depth.
 * `d0`/`d1` are the endpoint depths; returns the `[t0, t1]` parameter range
 * (0 = start, 1 = end) inside the window, or `null` if the segment is entirely
 * outside it. A segment parallel to the plane is in-or-out as a whole.
 */
function clipSegmentDepth(d0: number, d1: number, lo: number, hi: number): [number, number] | null {
  const dd = d1 - d0;
  if (Math.abs(dd) < 1e-12) {
    return d0 >= lo && d0 <= hi ? [0, 1] : null;
  }
  const ta = (lo - d0) / dd;
  const tb = (hi - d0) / dd;
  const t0 = Math.max(0, Math.min(ta, tb));
  const t1 = Math.min(1, Math.max(ta, tb));
  return t0 <= t1 ? [t0, t1] : null;
}
import {
  type ProjectionBandDepths,
  classifySegmentBand,
  bandVisibility,
  projectPointForPlane,
  signedDepth,
} from './projection-bands.js';
import { windingSign } from './mesh-winding.js';
import { weldIndices } from './mesh-weld.js';
import { onClipPlane, type ClipPlane } from './clip-rim.js';
import { registerSmoothEdge, smoothEdgeMayFold, smoothEdgeOnOutline, type MeshTopology } from './smooth-fold.js';

/**
 * Dot-product deadband for the silhouette test (issue #979).
 *
 * A silhouette edge separates a face that is front-facing (normal points
 * toward the viewer, `dot < -ε`) from one that is NOT front-facing. For an
 * axis-aligned box viewed straight down — the common floor-plan case — the top
 * face is front-facing while the four side faces are exactly perpendicular
 * (`dot ≈ 0`); the footprint outline is precisely the top-vs-side edges, so
 * "not front-facing" must include the perpendicular (deadband) faces, not just
 * strictly-back ones.
 *
 * The deadband must be larger than f32 normal noise so two perpendicular side
 * faces (`dot ≈ 0`) are classified identically and their shared vertical edge
 * doesn't flicker as a spurious silhouette. 1e-4 (~0.006°) absorbs the noise
 * without excluding any genuinely tilted face (e.g. a pitched roof).
 */
const SILHOUETTE_EPSILON = 1e-4;

/**
 * The least turn (radians, 1.5°) at a smooth edge that `extractEdges(mesh, true)` keeps as a possible outline of a
 * curved surface (`smooth-fold.ts`). A tessellated tube turns by its facet angle at every edge: 11.25° for FZK's
 * 32-sided stair column, 3.3° for its 108-sided handrail, 1.5° only past 240 sides. A terrain with millimetres of
 * noise over cells of decimetres turns by under 1° (2 mm over 0.5 m cells: 0.97° at most), and every such fold seen
 * level drew a line through it: a noisy level TIN went from 40 lines to 138. Below this, two faces are one surface.
 */
const SMOOTH_OUTLINE_MIN_ANGLE = (1.5 * Math.PI) / 180;

// ═══════════════════════════════════════════════════════════════════════════
// TYPES
// ═══════════════════════════════════════════════════════════════════════════

interface EdgeKey {
  minIdx: number;
  maxIdx: number;
}

interface EdgeInfo {
  v0Idx: number;
  v1Idx: number;
  faceIndices: number[];
}

// ═══════════════════════════════════════════════════════════════════════════
// EDGE EXTRACTOR CLASS
// ═══════════════════════════════════════════════════════════════════════════

export class EdgeExtractor {
  /** Crease angle threshold in radians */
  private creaseAngle: number;

  constructor(creaseAngleDegrees: number = 30) {
    this.creaseAngle = (creaseAngleDegrees * Math.PI) / 180;
  }

  /** Whether two faces whose normals are `angle` radians apart meet at a crease. */
  isCrease(angle: number): boolean {
    return angle > this.creaseAngle;
  }

  /**
   * Extract all feature edges from a mesh: creases and boundaries, and with
   * `withSmooth` the smooth edges a curved surface's outline can run along
   * (#557), which `extractSilhouettes` keeps only where the surface folds.
   * With `view`, only the smooth edges that can fold seen along it.
   */
  extractEdges(mesh: MeshData, withSmooth = false, view?: Vec3): EdgeData[] {
    const { positions, expressId, ifcType, modelIndex, origin } = mesh;
    // Adjacency is by POSITION, not by buffer index: tessellated meshes (and
    // every mesh the projection clipper emits) repeat a vertex per triangle,
    // which would otherwise make every triangle edge a boundary edge.
    const indices = weldIndices(positions, mesh.indices);

    // Build edge-to-face adjacency map
    const edgeMap = new Map<string, EdgeInfo>();
    const faceNormals: Vec3[] = [];

    const triangleCount = indices.length / 3;

    // First pass: compute face normals and build edge adjacency
    for (let t = 0; t < triangleCount; t++) {
      const i0 = indices[t * 3];
      const i1 = indices[t * 3 + 1];
      const i2 = indices[t * 3 + 2];

      // Get vertices in WORLD space (positions are stored in the element's
      // local frame; world = origin + local) — see section-cutter.ts.
      const v0 = this.getVertex(positions, i0, origin);
      const v1 = this.getVertex(positions, i1, origin);
      const v2 = this.getVertex(positions, i2, origin);

      // Compute face normal
      const faceNormal = this.computeFaceNormal(v0, v1, v2);
      faceNormals.push(faceNormal);

      // Register edges
      this.registerEdge(edgeMap, i0, i1, t);
      this.registerEdge(edgeMap, i1, i2, t);
      this.registerEdge(edgeMap, i2, i0, t);
    }

    // Orient the face normals OUTWARD before classification (issue #2682).
    // ifc-lite's winding is explicitly unreliable (see `MeshData.indices`), and
    // the silhouette test is winding-sensitive, so an inward-wound solid
    // silhouettes its far side and can lose its line work entirely. Negating
    // every normal is exactly what reversing every triangle does, so a mesh and
    // its reversed twin now classify identically. Crease classification is
    // unaffected: the dihedral angle between two normals is invariant under
    // negating both.
    if (windingSign(positions, indices) < 0) {
      for (let f = 0; f < faceNormals.length; f++) {
        const n = faceNormals[f];
        faceNormals[f] = vec3(-n.x, -n.y, -n.z);
      }
    }

    // Second pass: classify edges
    const edges: EdgeData[] = [];
    const topo: MeshTopology = { positions, origin, indices, normals: faceNormals, edgeFaces: edgeMap, creaseCos: Math.cos(this.creaseAngle) };

    const smoothView = view && vec3Normalize(view);
    for (const [, edgeInfo] of edgeMap) {
      let face0Normal: Vec3 | null = null;
      let face1Normal: Vec3 | null = null;
      let dihedralAngle = 0;
      let type: EdgeData['type'] = 'smooth';

      if (edgeInfo.faceIndices.length === 1) {
        // Boundary edge (only one adjacent face)
        type = 'boundary';
        face0Normal = faceNormals[edgeInfo.faceIndices[0]];
      } else if (edgeInfo.faceIndices.length >= 2) {
        face0Normal = faceNormals[edgeInfo.faceIndices[0]];
        face1Normal = faceNormals[edgeInfo.faceIndices[1]];

        // Compute dihedral angle
        const dot = Math.max(-1, Math.min(1, vec3Dot(face0Normal, face1Normal)));
        dihedralAngle = Math.acos(dot);

        // Classify as crease if angle exceeds threshold
        if (this.isCrease(dihedralAngle)) {
          type = 'crease';
        }
      }

      // With `withSmooth`, a smooth edge stays when its two faces are not flat together: the outline of a curved surface
      // (a tube, a column, a helical stringer) runs along smooth edges only, so dropping them left FZK's handrails, rails
      // and stair column without their long lines in a section, only their end caps (#557). A diagonal across one flat
      // face can never be an outline, so it goes.
      const smooth = type === 'smooth' && withSmooth && edgeInfo.faceIndices.length === 2 && dihedralAngle > SMOOTH_OUTLINE_MIN_ANGLE
        && (!smoothView || smoothEdgeMayFold(face0Normal!, face1Normal!, smoothView, SILHOUETTE_EPSILON));
      if (type !== 'smooth' || smooth) {
        const edge: EdgeData = {
          v0: this.getVertex(positions, edgeInfo.v0Idx, origin),
          v1: this.getVertex(positions, edgeInfo.v1Idx, origin),
          face0Normal,
          face1Normal,
          dihedralAngle,
          type,
          entityId: expressId,
          ifcType: ifcType || 'Unknown',
          modelIndex: modelIndex || 0,
        };
        if (smooth) registerSmoothEdge(edge, topo, edgeInfo.faceIndices[0], edgeInfo.faceIndices[1]);
        edges.push(edge);
      }
    }

    return edges;
  }

  /**
   * Extract silhouette edges for a given view direction
   * Silhouette edges are where one adjacent face is front-facing and the other is back-facing
   */
  extractSilhouettes(edges: EdgeData[], viewDirection: Vec3): EdgeData[] {
    const normalizedView = vec3Normalize(viewDirection);

    return edges.filter((edge) => {
      // Boundary edges are always silhouettes
      if (edge.type === 'boundary') {
        return true;
      }

      // Need both face normals for silhouette test
      if (!edge.face0Normal || !edge.face1Normal) {
        return false;
      }

      // A smooth edge (a curved surface) is on the outline only where the surface folds over (`smooth-fold.ts`).
      if (edge.type === 'smooth') return smoothEdgeOnOutline(edge, normalizedView, SILHOUETTE_EPSILON);

      const dot0 = vec3Dot(edge.face0Normal, normalizedView);
      const dot1 = vec3Dot(edge.face1Normal, normalizedView);

      // Silhouette: exactly one adjacent face is front-facing (normal toward
      // the viewer). "Not front-facing" deliberately includes perpendicular
      // (deadband) faces so the top-vs-side outline edges of an axis-aligned
      // box survive, while two perpendicular side faces (both not-front) don't
      // flicker into a spurious silhouette under f32 noise. See
      // SILHOUETTE_EPSILON.
      const front0 = dot0 < -SILHOUETTE_EPSILON;
      const front1 = dot1 < -SILHOUETTE_EPSILON;
      return front0 !== front1;
    });
  }

  /**
   * The edges an exterior view of a solid draws: its silhouette, and with
   * `includeCreases` every crease (a corner sharper than the crease angle) with
   * at least one front-facing face. A crease whose faces both turn away from the viewer is
   * on the far side of the solid and left out (the omitted back edges of a
   * box), so only the hidden-line pass has to deal with what OTHER elements
   * cover. Open (boundary) edges are silhouettes already, except those lying
   * in one of `clipPlanes`: the rim of a clip, which its caller draws.
   */
  extractExteriorEdges(edges: EdgeData[], viewDirection: Vec3, includeCreases = false, clipPlanes?: readonly ClipPlane[]): EdgeData[] {
    const view = vec3Normalize(viewDirection);
    const all = this.extractSilhouettes(edges, view);
    const silhouettes = clipPlanes?.length ? all.filter((e) => !onClipPlane(e, clipPlanes)) : all;
    if (!includeCreases) return silhouettes;
    const silhouetteSet = new Set(silhouettes);
    return edges.filter((edge) => {
      if (silhouetteSet.has(edge)) return true;
      if (edge.type !== 'crease' || !edge.face0Normal || !edge.face1Normal) return false;
      return vec3Dot(edge.face0Normal, view) < -SILHOUETTE_EPSILON || vec3Dot(edge.face1Normal, view) < -SILHOUETTE_EPSILON;
    });
  }

  /**
   * Convert silhouette edges into band-classified construction-projection
   * lines (issue #979). Each edge is classified by its own endpoints:
   *  - below the cut → `visibility: 'visible'` (thin solid)
   *  - above the cut → `visibility: 'hidden'`  (dashed)
   *  - outside both bands → dropped
   *
   * Projection uses the SAME basis as the section cutter
   * (`projectPointForPlane`), so silhouette lines coincide with cut polygons.
   * Emitted as `category: 'projection'` (the issue's "thin solid projected
   * edge"), not the heavier `silhouette` weight.
   */
  edgesToProjectionLines(
    edges: EdgeData[],
    plane: SectionPlaneConfig,
    depths: ProjectionBandDepths,
  ): DrawingLine[] {
    const lines: DrawingLine[] = [];
    // Band window in flip-adjusted depth: visible [-below, 0] ∪ overhead [0, above].
    const windowLo = -depths.below;
    const windowHi = depths.above;

    for (const edge of edges) {
      const d0 = signedDepth(edge.v0, plane);
      const d1 = signedDepth(edge.v1, plane);

      // Clip the 3D segment to the band window first, so a long sloped roof /
      // stair / ramp edge with only a small in-band overlap doesn't get
      // projected full-length outside the configured projection window.
      const clip = clipSegmentDepth(d0, d1, windowLo, windowHi);
      if (!clip) continue;

      const a = vec3Lerp(edge.v0, edge.v1, clip[0]);
      const b = vec3Lerp(edge.v0, edge.v1, clip[1]);

      const visibility = bandVisibility(classifySegmentBand(a, b, plane, depths));
      if (visibility === null) continue;

      const start = projectPointForPlane(a, plane);
      const end = projectPointForPlane(b, plane);

      // Skip degenerate (zero-length) projected segments.
      if (Math.abs(start.x - end.x) < EPSILON && Math.abs(start.y - end.y) < EPSILON) {
        continue;
      }

      // Flip-adjusted depths at the clipped endpoints: signedDepth is affine
      // along the segment, so lerp d0/d1 by the clip parameters.
      const dA = d0 + (d1 - d0) * clip[0];
      const dB = d0 + (d1 - d0) * clip[1];

      lines.push({
        line: { start, end },
        category: 'projection',
        visibility,
        entityId: edge.entityId,
        ifcType: edge.ifcType,
        modelIndex: edge.modelIndex,
        // Per-endpoint VIEW depth (issue #2639, see projection-bands.ts):
        // negated flip-adjusted depth, clamped at the cut plane. The
        // classifier lerps depth..depthEnd along the line.
        depth: Math.max(0, -dA),
        depthEnd: Math.max(0, -dB),
      });
    }

    return lines;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // PRIVATE HELPERS
  // ═══════════════════════════════════════════════════════════════════════════

  private getVertex(
    positions: Float32Array,
    index: number,
    origin?: [number, number, number],
  ): Vec3 {
    const base = index * 3;
    return origin
      ? vec3(
          positions[base] + origin[0],
          positions[base + 1] + origin[1],
          positions[base + 2] + origin[2],
        )
      : vec3(positions[base], positions[base + 1], positions[base + 2]);
  }

  private computeFaceNormal(v0: Vec3, v1: Vec3, v2: Vec3): Vec3 {
    const edge1 = vec3Sub(v1, v0);
    const edge2 = vec3Sub(v2, v0);
    const cross = vec3Cross(edge1, edge2);
    return vec3Normalize(cross);
  }

  private registerEdge(
    edgeMap: Map<string, EdgeInfo>,
    idx0: number,
    idx1: number,
    faceIndex: number
  ): void {
    // Use canonical edge key (smaller index first)
    const minIdx = Math.min(idx0, idx1);
    const maxIdx = Math.max(idx0, idx1);
    const key = `${minIdx}:${maxIdx}`;

    if (!edgeMap.has(key)) {
      edgeMap.set(key, {
        v0Idx: minIdx,
        v1Idx: maxIdx,
        faceIndices: [],
      });
    }
    edgeMap.get(key)!.faceIndices.push(faceIndex);
  }
}

