/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Section Cutter - Core algorithm for cutting 3D triangle meshes with a plane
 *
 * Generates 2D line segments and reconstructed polygons for architectural drawings.
 */

import type { MeshData } from '@ifc-lite/geometry';
import type {
  Vec3,
  SectionPlaneConfig,
  CutSegment,
  MeshCutResult,
  SectionCutResult,
} from './types.js';
import {
  vec3,
  EPSILON,
  getAxisNormal,
  projectTo2D,
  projectTo2DBasis,
} from './math.js';
import { PolygonBuilder } from './polygon-builder.js';
import { intersectTrianglePlane, meshPlaneEpsilon, viewedSide } from './plane-side.js';
import { prepareCuts, type PreparedCuts } from './prepared-cuts.js';

// ═══════════════════════════════════════════════════════════════════════════
// SECTION CUTTER CLASS
// ═══════════════════════════════════════════════════════════════════════════

export class SectionCutter {
  private planeNormal: Vec3;
  private planeDistance: number;
  private axis: 'x' | 'y' | 'z';
  private flipped: boolean;
  /** The sign of the signed distance of what the drawing looks at; a vertex on the plane counts on the other side (#749). */
  private viewed: 1 | -1;
  /** Set when `config.customPlane` is supplied — disables cardinal projection. */
  private customPlane: SectionPlaneConfig['customPlane'];
  /** The coordinate the plane's normal points along (0, 1, 2) for a cardinal plane; -1 for a custom one. */
  private axisIndex: number;

  constructor(config: SectionPlaneConfig) {
    this.axis = config.axis;
    this.flipped = config.flipped;
    this.viewed = viewedSide(config);
    this.customPlane = config.customPlane;
    this.axisIndex = config.customPlane ? -1 : config.axis === 'x' ? 0 : config.axis === 'y' ? 1 : 2;

    if (this.customPlane) {
      // Arbitrary-normal mode (issue #243). Use the explicit plane equation
      // verbatim; cardinal `axis` / `position` are still kept as a fallback
      // for legacy SVG export but the cutter math from here on uses
      // `customPlane.normal` + `customPlane.distance`.
      this.planeNormal = this.customPlane.normal;
      this.planeDistance = this.customPlane.distance;
    } else {
      // Plane equation `dot(x, n) = d` describes the same plane regardless of
      // which side is "kept", so we always use the unflipped normal here. Using
      // `getAxisNormal(axis, true)` flips the normal but leaves `position`
      // unchanged, which describes a DIFFERENT plane (e.g. y = 10 vs y = -10).
      // That mismatch is exactly what produced "flipped → empty 2D canvas":
      // the cutter looked for intersections at y = -position, far outside the
      // model, so no triangles intersected. The `flipped` flag is still kept
      // and used by `projectTo2D` below to mirror the U axis so the resulting
      // drawing stays oriented correctly when viewed from the opposite side.
      this.planeNormal = getAxisNormal(config.axis, false);
      this.planeDistance = config.position;
    }
  }

  /**
   * Cut all meshes with the section plane
   */
  cutMeshes(meshes: MeshData[], tick?: () => void): SectionCutResult {
    const startTime = performance.now();
    const { segments: allSegments, totalTriangles, intersectedTriangles } = this.cutSegments(meshes, tick);

    // Reconstruct closed polygons from segments
    const polygonBuilder = new PolygonBuilder();
    const polygons = polygonBuilder.buildPolygons(allSegments, tick);

    const processingTimeMs = performance.now() - startTime;

    return {
      segments: allSegments,
      polygons,
      stats: {
        totalTriangles,
        intersectedTriangles,
        segmentCount: allSegments.length,
        polygonCount: polygons.length,
        processingTimeMs,
      },
    };
  }

  /**
   * The segments `cutMeshes` cuts, without its polygons: a caller that builds its own (the drawing generator) need not
   * pay for them twice, which on one large element was half a minute and more (#863).
   */
  cutSegments(meshes: MeshData[], tick?: () => void): { segments: CutSegment[]; totalTriangles: number; intersectedTriangles: number } {
    const segmentArrays: CutSegment[][] = [];
    let totalTriangles = 0;
    let intersectedTriangles = 0;
    const prepared = this.prepare(meshes);

    // Process each mesh - collect segment arrays for efficient flattening
    for (let m = 0; m < meshes.length; m++) {
      tick?.();
      const result = this.cutPrepared(meshes[m], prepared, m);
      segmentArrays.push(result.segments);
      totalTriangles += result.trianglesProcessed;
      intersectedTriangles += result.trianglesIntersected;
    }

    // Flatten all segments at once (more efficient than repeated push(...spread))
    return { segments: segmentArrays.flat(), totalTriangles, intersectedTriangles };
  }

  /** `prepareCuts` for this cutter's plane. */
  prepare(meshes: readonly MeshData[]): PreparedCuts {
    return prepareCuts(meshes, this.axisIndex);
  }

  /**
   * Cut mesh `m` of the meshes `prepared` was made from (`prepare`). A mesh wholly on
   * one side of a cardinal plane is passed by without visiting a triangle (`wholeOnOneSide`); every other mesh is cut by
   * `cutSingleMesh`, with its element's tolerance.
   */
  cutPrepared(mesh: MeshData, prepared: PreparedCuts, m: number): MeshCutResult {
    const planeEps = prepared.epsilons[m];
    if (this.axisIndex >= 0 && this.wholeOnOneSide(mesh, planeEps, prepared.lo[m], prepared.hi[m], prepared.finite[m] === 1)) {
      return { segments: [], trianglesProcessed: mesh.indices.length / 3, trianglesIntersected: 0 };
    }
    return this.cutSingleMesh(mesh, planeEps);
  }

  /**
   * True when `cutSingleMesh` would find no triangle crossing a cardinal plane: every vertex it reads is on the same
   * side (`intersectTrianglePlane`'s `d * viewed > eps`).
   *
   * Along a cardinal plane a vertex's signed distance is `(p + origin) - distance` (the other coordinates times 0 add
   * nothing while they are finite), rounded the same way as the cut rounds it, and each rounding is monotone in `p`. So
   * its side is monotone in the vertex's local coordinate `p` along the axis, and the mesh's least and greatest decide it:
   * - No vertex on the viewed side: the extreme toward the viewed side is not on it. A NaN or an index past the
   *   positions gives a NaN distance, which is not on the viewed side either, so nothing else needs checking.
   * - Every vertex on the viewed side: the extreme away from it is, and nothing reads a NaN: every position and the
   *   origin are finite, and every index names a whole vertex of the positions.
   */
  private wholeOnOneSide(mesh: MeshData, eps: number, lo: number, hi: number, finite: boolean): boolean {
    const origin = mesh.origin;
    const toward = this.viewed === 1 ? hi : lo;
    const away = this.viewed === 1 ? lo : hi;
    if (!this.viewedAt(toward, origin, eps)) return true;
    if (!finite || !this.viewedAt(away, origin, eps)) return false;
    if (origin && !(Number.isFinite(origin[0]) && Number.isFinite(origin[1]) && Number.isFinite(origin[2]))) return false;
    const indices = mesh.indices;
    if (indices.length % 3 !== 0) return false;
    const vertexCount = Math.floor(mesh.positions.length / 3);
    for (let i = 0; i < indices.length; i++) {
      const index = indices[i];
      if (!(index >= 0 && index < vertexCount)) return false;
    }
    return true;
  }

  /** Whether a vertex at local coordinate `p` along the plane's axis is on the viewed side, rounded as `cutSingleMesh` rounds it. */
  private viewedAt(p: number, origin: MeshData['origin'], eps: number): boolean {
    return ((origin ? p + origin[this.axisIndex] : p) - this.planeDistance) * this.viewed > eps;
  }

  /**
   * Cut a single mesh with the section plane. `planeEps` is the plane tolerance of its element
   * (`prepareCuts`, so the layers of a wall agree); a mesh cut alone takes its own (`meshPlaneEpsilon`).
   */
  cutSingleMesh(mesh: MeshData, planeEps: number = meshPlaneEpsilon(mesh)): MeshCutResult {
    const segments: CutSegment[] = [];
    const { positions, indices, expressId, ifcType, modelIndex, origin, color, materialId } = mesh;

    const triangleCount = indices.length / 3;
    let intersectedCount = 0;
    const { x: nx, y: ny, z: nz } = this.planeNormal;
    const planeDistance = this.planeDistance;
    const viewed = this.viewed;

    for (let t = 0; t < triangleCount; t++) {
      const i0 = indices[t * 3];
      const i1 = indices[t * 3 + 1];
      const i2 = indices[t * 3 + 2];

      // Triangle vertices in WORLD space (positions are stored in the
      // element's local frame; world = origin + local). The section plane is
      // world-space, so we must lift each vertex by the per-mesh origin.
      const b0 = i0 * 3, b1 = i1 * 3, b2 = i2 * 3;
      const x0 = origin ? positions[b0] + origin[0] : positions[b0];
      const y0 = origin ? positions[b0 + 1] + origin[1] : positions[b0 + 1];
      const z0 = origin ? positions[b0 + 2] + origin[2] : positions[b0 + 2];
      const x1 = origin ? positions[b1] + origin[0] : positions[b1];
      const y1 = origin ? positions[b1 + 1] + origin[1] : positions[b1 + 1];
      const z1 = origin ? positions[b1 + 2] + origin[2] : positions[b1 + 2];
      const x2 = origin ? positions[b2] + origin[0] : positions[b2];
      const y2 = origin ? positions[b2 + 1] + origin[1] : positions[b2 + 1];
      const z2 = origin ? positions[b2 + 2] + origin[2] : positions[b2 + 2];

      // Signed distances from the plane, as `signedDistanceToPlane` computes them
      // (`dot(v, n) - distance`, the same operations in the same order), without
      // a vertex object for the triangles the plane misses.
      const d0 = x0 * nx + y0 * ny + z0 * nz - planeDistance;
      const d1 = x1 * nx + y1 * ny + z1 * nz - planeDistance;
      const d2 = x2 * nx + y2 * ny + z2 * nz - planeDistance;

      // A triangle wholly on one side is not cut (`intersectTrianglePlane`'s first test).
      const s0 = d0 * viewed > planeEps;
      if (s0 === (d1 * viewed > planeEps) && s0 === (d2 * viewed > planeEps)) continue;

      // Intersect triangle with plane
      const intersection = intersectTrianglePlane(
        vec3(x0, y0, z0), vec3(x1, y1, z1), vec3(x2, y2, z2), d0, d1, d2, planeEps, viewed,
      );

      if (intersection) {
        intersectedCount++;

        // `planeEps` is sized off the LOCAL (pre-origin) coordinates, the float32
        // noise floor of the values as stored, never the world-lifted ones: a small
        // element far from the model origin must keep a tight tolerance (#2622).
        // It is one value per element, so every triangle and every layer of a wall
        // puts a vertex on the same side of the plane (#749).
        const localMaxCoord = this.localMaxCoord(positions, i0, i1, i2);

        // Project 3D points to 2D. For face-picked custom planes use the
        // explicit basis so the polygon coordinates match the lift the
        // cap renderer applies — see `projectTo2DBasis` in math.ts.
        const p0_2d = this.customPlane
          ? projectTo2DBasis(intersection.p0, this.customPlane.origin, this.customPlane.tangent, this.customPlane.bitangent)
          : projectTo2D(intersection.p0, this.axis, this.flipped);
        const p1_2d = this.customPlane
          ? projectTo2DBasis(intersection.p1, this.customPlane.origin, this.customPlane.tangent, this.customPlane.bitangent)
          : projectTo2D(intersection.p1, this.axis, this.flipped);

        // Skip degenerate segments
        const dx = p1_2d.x - p0_2d.x;
        const dy = p1_2d.y - p0_2d.y;
        if (dx * dx + dy * dy < EPSILON * EPSILON) {
          continue;
        }

        segments.push({
          p0: intersection.p0,
          p1: intersection.p1,
          p0_2d,
          p1_2d,
          entityId: expressId,
          ifcType: ifcType || 'Unknown',
          modelIndex: modelIndex || 0,
          // Per-sub-mesh colour so material-layer walls/slabs split per layer
          // in the polygon builder. One MeshData == one layer == one colour.
          color, ...(materialId !== undefined ? { materialId } : {}),
          // LOCAL (pre-origin) magnitude — lets the polygon builder size its
          // scale-aware weld tolerance off the element's own extent instead
          // of `p0_2d`/`p1_2d`'s world-frame magnitude. See the field's
          // doc comment in types.ts and `localMaxCoord` above.
          localMaxCoord,
        });
      }
    }

    return {
      segments,
      trianglesProcessed: triangleCount,
      trianglesIntersected: intersectedCount,
    };
  }

  /**
   * Max |coordinate| of a triangle's LOCAL (pre-origin) vertex positions —
   * the `Float32Array` values exactly as stored, before the per-mesh RTC
   * `origin` translation. This is the quantity float32 rounding noise
   * actually scales with; deliberately does NOT take `origin` as a
   * parameter so a future edit can't accidentally fold it back in.
   */
  private localMaxCoord(positions: Float32Array, i0: number, i1: number, i2: number): number {
    let m = 0;
    for (let c = 0; c < 3; c++) {
      const base = (c === 0 ? i0 : c === 1 ? i1 : i2) * 3;
      const ax = Math.abs(positions[base]);
      const ay = Math.abs(positions[base + 1]);
      const az = Math.abs(positions[base + 2]);
      if (ax > m) m = ax;
      if (ay > m) m = ay;
      if (az > m) m = az;
    }
    return m;
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// STREAMING SECTION CUTTER (for large models)
// ═══════════════════════════════════════════════════════════════════════════

export interface StreamingSectionCutterOptions {
  /** Callback when a batch of segments is ready */
  onSegments?: (segments: CutSegment[], progress: number) => void;
  /** Batch size for streaming (number of meshes per batch) */
  batchSize?: number;
  /** Yield to event loop every N milliseconds */
  yieldIntervalMs?: number;
}

/**
 * Streaming section cutter for large models
 * Processes meshes in batches to avoid blocking the main thread
 */
export async function cutMeshesStreaming(
  meshes: MeshData[],
  config: SectionPlaneConfig,
  options: StreamingSectionCutterOptions = {}
): Promise<SectionCutResult> {
  const { onSegments, batchSize = 100, yieldIntervalMs = 16 } = options;

  const cutter = new SectionCutter(config);
  const startTime = performance.now();

  const allSegmentArrays: CutSegment[][] = [];
  let totalTriangles = 0;
  let intersectedTriangles = 0;
  let lastYield = performance.now();
  const prepared = cutter.prepare(meshes);

  for (let i = 0; i < meshes.length; i += batchSize) {
    const batch = meshes.slice(i, Math.min(i + batchSize, meshes.length));
    const batchSegmentArrays: CutSegment[][] = [];

    for (let b = 0; b < batch.length; b++) {
      const result = cutter.cutPrepared(batch[b], prepared, i + b);
      batchSegmentArrays.push(result.segments);
      totalTriangles += result.trianglesProcessed;
      intersectedTriangles += result.trianglesIntersected;
    }

    // Flatten batch for progress callback
    const batchSegments = batchSegmentArrays.flat();
    allSegmentArrays.push(batchSegments);

    // Report progress
    const progress = Math.min(1, (i + batch.length) / meshes.length);
    onSegments?.(batchSegments, progress);

    // Yield to event loop periodically
    const now = performance.now();
    if (now - lastYield > yieldIntervalMs) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      lastYield = performance.now();
    }
  }

  // Flatten all segments at once (more efficient than repeated push(...spread))
  const allSegments = allSegmentArrays.flat();

  // Build polygons from all segments
  const polygonBuilder = new PolygonBuilder();
  const polygons = polygonBuilder.buildPolygons(allSegments);

  const processingTimeMs = performance.now() - startTime;

  return {
    segments: allSegments,
    polygons,
    stats: {
      totalTriangles,
      intersectedTriangles,
      segmentCount: allSegments.length,
      polygonCount: polygons.length,
      processingTimeMs,
    },
  };
}
