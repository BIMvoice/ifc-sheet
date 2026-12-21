/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The cutter passes by a mesh wholly on one side of a cardinal plane without visiting its triangles, and reads a
 * triangle's distances without vertex objects. Neither may change a segment: here the cut of a mixed set of meshes is
 * compared, to the bit and in order, with a straightforward cut that visits every triangle as the cutter did before.
 */

import { describe, it, expect } from 'vitest';
import type { MeshData } from '@ifc-lite/geometry';
import { SectionCutter, cutMeshesStreaming } from './section-cutter.js';
import type { CutSegment, SectionPlaneConfig, Vec3 } from './types.js';
import { makeEntityKey } from './types.js';
import { EPSILON, getAxisNormal, projectTo2D, projectTo2DBasis, signedDistanceToPlane, vec3 } from './math.js';
import { intersectTrianglePlane, meshPlaneEpsilon, viewedSide } from './plane-side.js';

/** Every triangle visited, as `SectionCutter.cutSegments` did before meshes were passed by. */
function referenceCut(meshes: readonly MeshData[], config: SectionPlaneConfig): CutSegment[] {
  const normal = config.customPlane ? config.customPlane.normal : getAxisNormal(config.axis, false);
  const distance = config.customPlane ? config.customPlane.distance : config.position;
  const viewed = viewedSide(config);
  const elementEps = new Map<string, number>();
  for (const mesh of meshes) {
    const key = makeEntityKey(mesh.modelIndex ?? 0, mesh.expressId);
    const eps = meshPlaneEpsilon(mesh);
    if (eps > (elementEps.get(key) ?? 0)) elementEps.set(key, eps);
  }
  const out: CutSegment[] = [];
  for (const mesh of meshes) {
    const { positions, indices, origin } = mesh;
    const eps = elementEps.get(makeEntityKey(mesh.modelIndex ?? 0, mesh.expressId)) as number;
    const vertex = (i: number): Vec3 => origin
      ? vec3(positions[i * 3] + origin[0], positions[i * 3 + 1] + origin[1], positions[i * 3 + 2] + origin[2])
      : vec3(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]);
    for (let t = 0; t < indices.length / 3; t++) {
      const ids = [indices[t * 3], indices[t * 3 + 1], indices[t * 3 + 2]];
      const v0 = vertex(ids[0]);
      const v1 = vertex(ids[1]);
      const v2 = vertex(ids[2]);
      const cut = intersectTrianglePlane(
        v0, v1, v2,
        signedDistanceToPlane(v0, normal, distance), signedDistanceToPlane(v1, normal, distance), signedDistanceToPlane(v2, normal, distance),
        eps, viewed,
      );
      if (!cut) continue;
      const to2d = (p: Vec3) => config.customPlane
        ? projectTo2DBasis(p, config.customPlane.origin, config.customPlane.tangent, config.customPlane.bitangent)
        : projectTo2D(p, config.axis, config.flipped);
      const p0_2d = to2d(cut.p0);
      const p1_2d = to2d(cut.p1);
      const dx = p1_2d.x - p0_2d.x;
      const dy = p1_2d.y - p0_2d.y;
      if (dx * dx + dy * dy < EPSILON * EPSILON) continue;
      let localMaxCoord = 0;
      for (const i of ids) {
        for (let c = 0; c < 3; c++) {
          const a = Math.abs(positions[i * 3 + c]);
          if (a > localMaxCoord) localMaxCoord = a;
        }
      }
      out.push({
        p0: cut.p0, p1: cut.p1, p0_2d, p1_2d,
        entityId: mesh.expressId, ifcType: mesh.ifcType || 'Unknown', modelIndex: mesh.modelIndex || 0,
        color: mesh.color, ...(mesh.materialId !== undefined ? { materialId: mesh.materialId } : {}),
        localMaxCoord,
      });
    }
  }
  return out;
}

/** A seeded generator, so a failure repeats. */
function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Place = 'beyond' | 'viewed' | 'across' | 'near' | 'on';

/**
 * A mesh of `triangles` triangles whose world coordinate along axis `k` is placed relative to `plane` as `place` says
 * (`near`: within a few tolerances of it; `on`: on it), the others spread over a few metres, stored about `origin`.
 */
function meshOf(
  rng: () => number, expressId: number, k: number, plane: number, place: Place, origin: [number, number, number] | undefined,
  triangles = 6,
): MeshData {
  const vertices = triangles * 3;
  const positions = new Float32Array(vertices * 3);
  for (let v = 0; v < vertices; v++) {
    for (let c = 0; c < 3; c++) {
      const o = origin ? origin[c] : 0;
      let world = (rng() - 0.5) * 6 + o;
      if (c === k) {
        const along = place === 'beyond' || place === 'viewed' ? 1e-4 + rng() * 2
          : place === 'across' ? (rng() - 0.5) * 2
          : place === 'near' ? (rng() - 0.5) * 6e-5
          : 0;
        world = plane + (place === 'beyond' ? along : place === 'viewed' ? -along : along);
      }
      positions[v * 3 + c] = world - o;
    }
  }
  const indices = new Uint32Array(vertices);
  for (let i = 0; i < vertices; i++) indices[i] = i;
  return {
    expressId, ifcType: 'IfcWall', modelIndex: expressId % 2,
    positions, normals: new Float32Array(positions.length), indices,
    color: [0.5, 0.5, 0.5, 1], ...(expressId % 3 === 0 ? { materialId: expressId } : {}),
    ...(origin ? { origin } : {}),
  } as unknown as MeshData;
}

/** Meshes beyond, before, across, near and on the plane, at small and large origins, with several meshes per element. */
function setOf(seed: number, k: number, plane: number, flipViewed: boolean): MeshData[] {
  const rng = random(seed);
  const places: Place[] = ['beyond', 'viewed', 'across', 'near', 'on'];
  const origins: ([number, number, number] | undefined)[] = [undefined, [0, 0, 0], [12.25, -40.5, 3.125], [512_000.5, -1_250_000.25, 91.75]];
  const meshes: MeshData[] = [];
  let id = 1;
  for (const origin of origins) {
    for (const place of places) {
      for (let copy = 0; copy < 3; copy++) {
        // `viewed` and `beyond` are named for a plane that is not flipped; flipping swaps which side is looked at.
        const side = flipViewed && (place === 'beyond' || place === 'viewed') ? (place === 'beyond' ? 'viewed' : 'beyond') : place;
        meshes.push(meshOf(rng, id, k, plane, side, origin));
        // A second layer of the same element, so it takes the element's tolerance, not its own.
        if (copy === 0) meshes.push(meshOf(rng, id, k, plane, side, origin, 2));
        id++;
      }
    }
  }
  return meshes;
}

/** Meshes the pass-by must not mistake for wholly on one side: unreadable vertices on the viewed side. */
function oddMeshesOf(k: number, plane: number, toward: 1 | -1): MeshData[] {
  const at = (along: number): number[] => { const p = [0.5, 0.5, 0.5]; p[k] = plane + toward * along; return p; };
  const mesh = (expressId: number, positions: number[], indices: number[], origin?: [number, number, number]): MeshData => ({
    expressId, ifcType: 'IfcSlab', modelIndex: 0,
    positions: new Float32Array(positions), normals: new Float32Array(positions.length), indices: new Uint32Array(indices),
    color: [1, 1, 1, 1], ...(origin ? { origin } : {}),
  } as unknown as MeshData);
  const viewed = [...at(1), ...at(2), ...at(3)];
  const nan = [...at(1), ...at(2), ...at(3)];
  nan[(k + 1) % 3 + 3] = NaN;
  const infinite = [...at(1), ...at(2), ...at(3)];
  infinite[(k + 1) % 3 + 6] = Infinity;
  const infiniteOrigin: [number, number, number] = [0, 0, 0];
  infiniteOrigin[(k + 1) % 3] = Infinity;
  return [
    mesh(9001, nan, [0, 1, 2]),
    mesh(9002, infinite, [0, 1, 2]),
    mesh(9003, viewed, [0, 1, 5]), // an index past the positions
    mesh(9004, viewed, [0, 1, 2, 0]), // a triangle cut short
    mesh(9005, viewed, [0, 1, 2], infiniteOrigin),
    mesh(9006, [], []),
    mesh(9007, [...viewed, 0.5], [0, 1, 2, 2, 1, 3]), // a vertex cut short
  ];
}

const AXES: SectionPlaneConfig['axis'][] = ['x', 'y', 'z'];

describe('SectionCutter — a mesh wholly on one side is passed by, every segment unchanged', () => {
  for (const axis of AXES) {
    const k = AXES.indexOf(axis);
    for (const flipped of [false, true]) {
      for (const reflected of axis === 'z' ? [false, true] : [false]) {
        const config: SectionPlaneConfig = { axis, position: 1.375, flipped, ...(reflected ? { reflected } : {}) };
        const toward = viewedSide(config);
        it(`axis ${axis}${flipped ? ', flipped' : ''}${reflected ? ', reflected' : ''}: the same segments, in the same order, to the bit`, () => {
          const meshes = [...setOf(749 + k * 7 + (flipped ? 1 : 0), k, config.position, toward === 1), ...oddMeshesOf(k, config.position, toward)];
          const expected = referenceCut(meshes, config);
          // The set is cut somewhere, and some of its meshes are not cut at all.
          expect(expected.length).toBeGreaterThan(20);
          expect(new Set(expected.map((s) => s.entityId)).size).toBeLessThan(new Set(meshes.map((m) => m.expressId)).size);
          const result = new SectionCutter(config).cutSegments(meshes);
          expect(result.segments).toEqual(expected);
          expect(result.totalTriangles).toBe(meshes.reduce((n, m) => n + m.indices.length / 3, 0));
        });
      }
    }
  }

  it('a mesh whose nearest vertex is within a tolerance or two of the plane is passed by only when the cut finds nothing', () => {
    // One vertex at the tolerance, a hair either side of it and on the plane; the other two 0.5 m and 0.6 m off it, on
    // one side or the other, so the mesh lies on one side of the plane or just reaches across it.
    const eps = 1e-5;
    const offsets = [-2, -1.01, -1, -0.99, -0.5, 0, 0.5, 0.99, 1, 1.01, 2];
    for (const flipped of [false, true]) {
      const config: SectionPlaneConfig = { axis: 'z', position: 3, flipped };
      const meshes: MeshData[] = [];
      for (const side of [1, -1]) {
        for (const f of offsets) {
          meshes.push({
            expressId: 100 + meshes.length, ifcType: 'IfcBeam', modelIndex: 0,
            positions: new Float32Array([0, 0, 3 + f * eps, 1, 0, 3 + side * 0.5, 0, 1, 3 + side * 0.6]), normals: new Float32Array(9),
            indices: new Uint32Array([0, 1, 2]), color: [1, 1, 1, 1], origin: [0, 0, 0],
          } as unknown as MeshData);
        }
      }
      const expected = referenceCut(meshes, config);
      expect(expected.length).toBeGreaterThan(0);
      expect(expected.length).toBeLessThan(meshes.length);
      expect(new SectionCutter(config).cutSegments(meshes).segments).toEqual(expected);
    }
  });

  it('streaming cuts the same segments, its batches taking the tolerance of the whole set', async () => {
    const config: SectionPlaneConfig = { axis: 'y', position: 1.375, flipped: false };
    const meshes = setOf(2622, 1, config.position, false);
    const streamed = await cutMeshesStreaming(meshes, config, { batchSize: 7 });
    expect(streamed.segments).toEqual(referenceCut(meshes, config));
  });

  it('a custom plane visits every mesh and cuts the same segments', () => {
    const n = { x: 0.6, y: 0.8, z: 0 };
    const config: SectionPlaneConfig = {
      axis: 'x', position: 0, flipped: false,
      customPlane: { normal: n, distance: 1.375, origin: { x: 0.825, y: 1.1, z: 0 }, tangent: { x: -0.8, y: 0.6, z: 0 }, bitangent: { x: 0, y: 0, z: 1 } },
    };
    const meshes = setOf(243, 0, 1.375, false);
    const expected = referenceCut(meshes, config);
    expect(expected.length).toBeGreaterThan(0);
    expect(new SectionCutter(config).cutSegments(meshes).segments).toEqual(expected);
  });
});
