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
import { makeEntityKey } from './types.js';
import {
  vec3,
  EPSILON,
  getAxisNormal,
  signedDistanceToPlane,
  projectTo2D,
  projectTo2DBasis,
} from './math.js';
import { PolygonBuilder } from './polygon-builder.js';
import { entityPlaneEpsilons, intersectTrianglePlane, meshPlaneEpsilon, viewedSide } from './plane-side.js';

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

  constructor(config: SectionPlaneConfig) {
    this.axis = config.axis;
    this.flipped = config.flipped;
    this.viewed = viewedSide(config);
    this.customPlane = config.customPlane;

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
    const epsilons = entityPlaneEpsilons(meshes);

    // Process each mesh - collect segment arrays for efficient flattening
    for (const mesh of meshes) {
      tick?.();
      const result = this.cutSingleMesh(mesh, epsilons.get(makeEntityKey(mesh.modelIndex ?? 0, mesh.expressId)));
      segmentArrays.push(result.segments);
      totalTriangles += result.trianglesProcessed;
      intersectedTriangles += result.trianglesIntersected;
    }

    // Flatten all segments at once (more efficient than repeated push(...spread))
    return { segments: segmentArrays.flat(), totalTriangles, intersectedTriangles };
  }

  /**
   * Cut a single mesh with the section plane. `planeEps` is the plane tolerance of its element
   * (`entityPlaneEpsilons`, so the layers of a wall agree); a mesh cut alone takes its own (`meshPlaneEpsilon`).
   */
  cutSingleMesh(mesh: MeshData, planeEps: number = meshPlaneEpsilon(mesh)): MeshCutResult {
    const segments: CutSegment[] = [];
    const { positions, indices, expressId, ifcType, modelIndex, origin, color, materialId } = mesh;

    const triangleCount = indices.length / 3;
    let intersectedCount = 0;

    for (let t = 0; t < triangleCount; t++) {
      const i0 = indices[t * 3];
      const i1 = indices[t * 3 + 1];
      const i2 = indices[t * 3 + 2];

      // Get triangle vertices in WORLD space (positions are stored in the
      // element's local frame; world = origin + local). The section plane is
      // world-space, so we must lift each vertex by the per-mesh origin.
      const v0 = this.getVertex(positions, i0, origin);
      const v1 = this.getVertex(positions, i1, origin);
      const v2 = this.getVertex(positions, i2, origin);

      // Compute signed distances from plane
      const d0 = signedDistanceToPlane(v0, this.planeNormal, this.planeDistance);
      const d1 = signedDistanceToPlane(v1, this.planeNormal, this.planeDistance);
      const d2 = signedDistanceToPlane(v2, this.planeNormal, this.planeDistance);

      // `planeEps` is sized off the LOCAL (pre-origin) coordinates, the float32
      // noise floor of the values as stored, never the world-lifted ones: a small
      // element far from the model origin must keep a tight tolerance (#2622).
      // It is one value per element, so every triangle and every layer of a wall
      // puts a vertex on the same side of the plane (#749).
      const localMaxCoord = this.localMaxCoord(positions, i0, i1, i2);

      // Intersect triangle with plane
      const intersection = intersectTrianglePlane(v0, v1, v2, d0, d1, d2, planeEps, this.viewed);

      if (intersection) {
        intersectedCount++;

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
   * Get vertex from positions array
   */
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

  /**
   * Max |coordinate| of a triangle's LOCAL (pre-origin) vertex positions —
   * the `Float32Array` values exactly as stored, before the per-mesh RTC
   * `origin` translation. This is the quantity float32 rounding noise
   * actually scales with; deliberately does NOT take `origin` as a
   * parameter so a future edit can't accidentally fold it back in.
   */
  private localMaxCoord(positions: Float32Array, i0: number, i1: number, i2: number): number {
    let m = 0;
    for (const i of [i0, i1, i2]) {
      const base = i * 3;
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
  const epsilons = entityPlaneEpsilons(meshes);

  for (let i = 0; i < meshes.length; i += batchSize) {
    const batch = meshes.slice(i, Math.min(i + batchSize, meshes.length));
    const batchSegmentArrays: CutSegment[][] = [];

    for (const mesh of batch) {
      const result = cutter.cutSingleMesh(mesh, epsilons.get(makeEntityKey(mesh.modelIndex ?? 0, mesh.expressId)));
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
