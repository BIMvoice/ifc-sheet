/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Internal software depth rasterizer backing HiddenLineClassifier.
 *
 * Rasterizes the KEPT half of the section - flip-adjusted signed depth
 * `d` in `[-occluderDepth, 0]`, see the sign-convention comment in
 * projection-bands.ts - into a per-pixel minimum buffer of VIEW DEPTHS
 * (`-d`): 0 at the cut plane, increasing into the kept half, smaller means
 * nearer the viewer. Before issue #2639 the rasterizer sampled the CUT-AWAY
 * half instead, so nothing that could actually occlude was ever rasterized.
 *
 * Depth and 2D projection reuse the exact plane-aware helpers the line
 * producers use (`signedDepth` / `projectPointForPlane`), so the buffer and
 * the lines sampled against it agree on frame and sign by construction,
 * for cardinal and custom planes alike.
 *
 * The vertex fetch, the projected-extent walk and the barycentric test are
 * shared with the shaded colour raster via `raster-core.ts`. The per-pixel
 * loop below is NOT shared: this one maps the extent onto `width - 1` (pixel
 * CENTRES sit on the bounds edges), which is right for sampling a buffer and
 * wrong for an image whose rectangle must cover the extent exactly, so
 * `color-raster.ts` maps edge-to-edge instead.
 *
 * Internal module: not exported from the package index.
 */

import type { MeshData } from '@ifc-lite/geometry';
import type { Bounds2D, SectionPlaneConfig } from './types.js';
import { EPSILON } from './math.js';
import { signedDepth, projectPointForPlane } from './projection-bands.js';
import type { RasterVertex } from './raster-core.js';
import { getVertex, barycentricCoords, computeProjectedBounds } from './raster-core.js';

/** One number per element across federated models: its express id within its model's slot. */
export function ownerKey(expressId: number, modelIndex: number): number {
  return modelIndex * 2 ** 32 + expressId;
}

export interface DepthRaster {
  /** Per-pixel minimum view depth; Infinity where nothing rasterized. */
  buffer: Float32Array;
  /** The element nearest in each pixel (`ownerKey` of its mesh), -1 where nothing rasterized: whose surface a pixel shows. */
  owners: Float64Array;
  /**
   * Per pixel, how the depth of the surface it shows changes from one pixel to the next along x (`gradX`) and y
   * (`gradY`): 0 for a face seen square on, large for one seen at a glancing angle. The buffer holds the depth at the
   * pixel's centre; with these, the depth of the same surface anywhere in the pixel (#831).
   */
  gradX: Float32Array;
  gradY: Float32Array;
  width: number;
  height: number;
  bounds: Bounds2D;
}

/**
 * 2D bounds of every occluder vertex whose view depth lies in
 * `[0, occluderDepth]` (the kept half of the section), grown by a 1% margin
 * so geometry on the exact edge still rasterizes cleanly. Empty (non-finite)
 * when no vertex is in the window: the caller degrades to "everything
 * visible".
 */
export function computeOccluderBounds(
  meshes: MeshData[],
  plane: SectionPlaneConfig,
  occluderDepth: number,
): Bounds2D {
  return computeProjectedBounds(meshes, plane, occluderDepth, 0.01);
}

/**
 * Build the min-view-depth raster for the kept half of the section.
 * Returns `null` when the bounds are empty or degenerate (no in-window
 * occluder and none supplied): nothing can occlude, so the caller must
 * classify every line visible instead of sampling a buffer with NaN
 * coordinates (which classified EVERYTHING hidden - issue #2639).
 */
export function buildDepthRaster(
  meshes: MeshData[],
  plane: SectionPlaneConfig,
  occluderDepth: number,
  resolution: number,
  depthBias: number,
  bounds?: Bounds2D,
  tick?: () => void,
): DepthRaster | null {
  const b = bounds ?? computeOccluderBounds(meshes, plane, occluderDepth);
  const boundsWidth = b.max.x - b.min.x;
  const boundsHeight = b.max.y - b.min.y;

  if (
    !Number.isFinite(boundsWidth) ||
    !Number.isFinite(boundsHeight) ||
    boundsWidth < EPSILON ||
    boundsHeight < EPSILON
  ) {
    return null;
  }

  let width: number;
  let height: number;
  const aspect = boundsWidth / boundsHeight;
  if (aspect > 1) {
    width = resolution;
    height = Math.max(1, Math.floor(resolution / aspect));
  } else {
    height = resolution;
    width = Math.max(1, Math.floor(resolution * aspect));
  }

  const buffer = new Float32Array(width * height);
  buffer.fill(Infinity);
  const owners = new Float64Array(width * height).fill(-1);
  const gradX = new Float32Array(width * height);
  const gradY = new Float32Array(width * height);

  const raster: DepthRaster = { buffer, owners, gradX, gradY, width, height, bounds: b };

  for (const mesh of meshes) {
    tick?.();
    rasterizeMesh(raster, mesh, plane, occluderDepth, depthBias, tick);
  }

  return raster;
}

/** Triangles rasterized between two ticks within one mesh: a power of two. */
const TICK_TRIANGLES = 64;

function rasterizeMesh(
  raster: DepthRaster,
  mesh: MeshData,
  plane: SectionPlaneConfig,
  occluderDepth: number,
  depthBias: number,
  tick?: () => void,
): void {
  const { positions, indices, origin } = mesh;
  const triangleCount = indices.length / 3;
  const owner = ownerKey(mesh.expressId, mesh.modelIndex ?? 0);
  const { width, height, bounds } = raster;

  const inWindow = (viewDepth: number) => viewDepth >= 0 && viewDepth <= occluderDepth;

  // Each vertex in pixels, with its depth, once: a mesh's triangles share them.
  const n = Math.floor(positions.length / 3);
  if (PIXELS.length < n * 3) PIXELS = new Float64Array(n * 6);
  const at = PIXELS;
  for (let i = 0; i < n; i++) {
    const v = getVertex(positions, i, origin);
    const uv = projectPointForPlane(v, plane);
    at[i * 3] = ((uv.x - bounds.min.x) / (bounds.max.x - bounds.min.x)) * (width - 1);
    at[i * 3 + 1] = ((uv.y - bounds.min.y) / (bounds.max.y - bounds.min.y)) * (height - 1);
    at[i * 3 + 2] = -signedDepth(v, plane);
  }
  const corner = (o: number): RasterVertex => ({ x: at[o], y: at[o + 1], depth: at[o + 2] });

  for (let t = 0; t < triangleCount; t++) {
    // One mesh's triangles can each fill most of the raster (long slivers across a whole elevation), so the worker
    // hears from here within a mesh too, not only between meshes (#863).
    if ((t & (TICK_TRIANGLES - 1)) === TICK_TRIANGLES - 1) tick?.();
    const a = indices[t * 3] * 3, b = indices[t * 3 + 1] * 3, c = indices[t * 3 + 2] * 3;
    if (!(Math.max(a, b, c) < n * 3)) continue; // a corner the mesh does not have

    // Skip triangles entirely outside the kept-half window.
    if (!inWindow(at[a + 2]) && !inWindow(at[b + 2]) && !inWindow(at[c + 2])) {
      continue;
    }
    // A finely meshed part is drawn by triangles far smaller than a pixel, most of which hold no pixel's centre (#913).
    if (missesCentres(at[a], at[b], at[c]) || missesCentres(at[a + 1], at[b + 1], at[c + 1])) continue;

    rasterizeTriangle(raster, corner(a), corner(b), corner(c), depthBias, owner);
  }
}

/** The vertices of the mesh being rasterized: pixel x, pixel y, view depth. Reused, so a mesh allocates none. */
let PIXELS = new Float64Array(3 * 1024);

/**
 * Whether no pixel centre (a whole number and a half) lies between the least and the greatest of a triangle's three
 * coordinates along one axis, widened by far more than the test of a centre rounds by (that grows with the triangle):
 * the triangle then fills no pixel.
 */
function missesCentres(p: number, q: number, r: number): boolean {
  const lo = Math.min(p, q, r), hi = Math.max(p, q, r);
  const margin = 0.01 + 0.01 * (hi - lo);
  return Math.floor(hi + margin - 0.5) < lo - margin - 0.5;
}

/** Pixels around a row's centre within which the triangle is looked for (`rowExtent`): far more than its test rounds by. */
const ROW_REACH = 1;
/** The last `rowExtent`: least and greatest x. */
const ROW = new Float64Array(2);

/** The x extent of the triangle within `lo <= y <= hi`, in `ROW`; false when no part of it is there. */
function rowExtent(a: RasterVertex, b: RasterVertex, c: RasterVertex, lo: number, hi: number): boolean {
  ROW[0] = Infinity; ROW[1] = -Infinity;
  if (a.y >= lo && a.y <= hi) take(a.x);
  if (b.y >= lo && b.y <= hi) take(b.x);
  if (c.y >= lo && c.y <= hi) take(c.x);
  edgeAt(a, b, lo); edgeAt(a, b, hi);
  edgeAt(b, c, lo); edgeAt(b, c, hi);
  edgeAt(c, a, lo); edgeAt(c, a, hi);
  return ROW[0] <= ROW[1];
}

function take(x: number): void {
  if (x < ROW[0]) ROW[0] = x;
  if (x > ROW[1]) ROW[1] = x;
}

/** Where edge `p`-`q` crosses the row `y`, if it does between its ends. */
function edgeAt(p: RasterVertex, q: RasterVertex, y: number): void {
  if ((p.y - y) * (q.y - y) < 0) take(p.x + ((q.x - p.x) * (y - p.y)) / (q.y - p.y));
}

function rasterizeTriangle(
  raster: DepthRaster,
  px0: RasterVertex,
  px1: RasterVertex,
  px2: RasterVertex,
  depthBias: number,
  owner: number,
): void {
  const { buffer, owners, gradX, gradY, width, height } = raster;

  // A face seen edge-on covers no area. Its Gram determinant below is a
  // difference of two equal products of pixel coordinates, so it came out as
  // rounding noise rather than 0 and the face filled a broken column of pixels
  // at arbitrary depths between its vertices'. That column hid a sloped
  // element's own outline once outline lines carried their own depth (FZK's
  // roof slab, Refs #557). The cross product of the same edges is exactly 0.
  const cross = (px1.x - px0.x) * (px2.y - px0.y) - (px1.y - px0.y) * (px2.x - px0.x);
  const span = Math.max(Math.hypot(px1.x - px0.x, px1.y - px0.y), Math.hypot(px2.x - px0.x, px2.y - px0.y), Math.hypot(px2.x - px1.x, px2.y - px1.y));
  if (Math.abs(cross) <= 1e-6 * span * span) {
    return;
  }

  // The face's depth gradient over the pixel grid: depth = a·x + b·y + c.
  const e1 = px1.depth - px0.depth, e2 = px2.depth - px0.depth;
  const gx = (e1 * (px2.y - px0.y) - e2 * (px1.y - px0.y)) / cross;
  const gy = (e2 * (px1.x - px0.x) - e1 * (px2.x - px0.x)) / cross;

  const minX = Math.max(0, Math.floor(Math.min(px0.x, px1.x, px2.x)));
  const maxX = Math.min(width - 1, Math.ceil(Math.max(px0.x, px1.x, px2.x)));
  const minY = Math.max(0, Math.floor(Math.min(px0.y, px1.y, px2.y)));
  const maxY = Math.min(height - 1, Math.ceil(Math.max(px0.y, px1.y, px2.y)));

  for (let py = minY; py <= maxY; py++) {
    // Only the pixels near the triangle on this row are tested, not its whole bounding box: a long sliver across an
    // elevation filled a box of most of the raster for a few pixels of area, and one mesh of 6,907 of them (the size of
    // the largest mesh in #863) took 103 s. A centre the test accepts lies on the triangle up to its rounding, so the
    // row takes the triangle's extent within a pixel above and below the centre, a pixel and a half wider each side.
    if (!rowExtent(px0, px1, px2, py + 0.5 - ROW_REACH, py + 0.5 + ROW_REACH)) continue;
    const fromX = Math.max(minX, Math.floor(ROW[0] - ROW_REACH - 0.5));
    const toX = Math.min(maxX, Math.ceil(ROW[1] + ROW_REACH - 0.5));
    for (let px = fromX; px <= toX; px++) {
      const bary = barycentricCoords(px + 0.5, py + 0.5, px0, px1, px2);

      if (bary.u >= 0 && bary.v >= 0 && bary.w >= 0) {
        const depth = bary.u * px0.depth + bary.v * px1.depth + bary.w * px2.depth;

        // The above-cut portion of a straddling triangle is cut away by the
        // section and must not occlude anything in the kept half.
        if (depth < -depthBias) {
          continue;
        }

        const idx = py * width + px;
        if (depth < buffer[idx]) {
          buffer[idx] = depth;
          owners[idx] = owner;
          gradX[idx] = gx;
          gradY[idx] = gy;
        }
      }
    }
  }
}
