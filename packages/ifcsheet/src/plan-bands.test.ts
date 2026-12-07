/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #623: the projection bands of a plan, from the one function the app's hook and the engine's sheets share
 * (`planProjectionBands`). The app against the engine on real models is
 * `apps/viewer/src/project/plan-multilevel.parity.test.tsx`; these are the rules it computes by.
 */

import { describe, expect, it } from 'vitest';
import { nextStoreyFloor, planLevelFloors, planProjectionBands, storeyFloorsOf, type PlanBandsInput } from './plan-projection.js';
import type { PlanProjectView, ProjectLevel } from './document.js';
import { sectionConfigFor } from './view-drawings.js';

/** Two storeys, floors at 0 and 3 m, the model from -1 to 6 m, a cut at 1.2 m. */
const base: PlanBandsInput = {
  depth: null, projectionOn: true, floors: [0, 3], position: 1.2, axisMin: -1, axisMax: 6,
  down: true, custom: false, flipped: false, reflected: false,
};
const bands = (over: Partial<PlanBandsInput>) => {
  const { projectionBelowDepth: below, projectionAboveDepth: above, clipProjectionBands: clip, projectionDepth } = planProjectionBands({ ...base, ...over });
  return { below, above, clip, projectionDepth };
};

describe('planProjectionBands (#623)', () => {
  it('scopes an automatic plan to its storey from two floors up: the floor below, the next floor above', () => {
    expect(bands({})).toEqual({ below: 2.2, above: 1.8, clip: false, projectionDepth: 3.5 });
  });

  it('leaves the bands over the whole extent with one floor or with none', () => {
    for (const over of [{ floors: [0] }, { floors: null }]) {
      const b = bands(over);
      expect(b.above + b.below, JSON.stringify(over)).toBeGreaterThan(5);
    }
  });

  it('swaps the two sides for a plane that looks up, so the storey keeps its own floor and ceiling', () => {
    const up = bands({ reflected: true });
    expect(up.below).toBeCloseTo(1.8, 9);
    // the reflected plan sees only above its cut
    expect(up.above).toBe(1e-3);
    const flipped = bands({ flipped: true });
    expect(flipped.below).toBeCloseTo(1.8, 9);
    expect(flipped.above).toBeCloseTo(2.2, 9);
  });

  it('a bounded depth is the floor side exactly and keeps the storey\'s ceiling side; 0 shows the cut only', () => {
    expect(bands({ depth: 1.2 })).toMatchObject({ below: 1.2, above: 1.8, clip: true });
    expect(bands({ depth: 0, projectionOn: false })).toMatchObject({ below: 0, above: 0, clip: true });
  });

  it('a section or custom plane projects its automatic depth and nothing above', () => {
    expect(bands({ down: false, automaticDepth: 7 })).toMatchObject({ below: 7, above: 1e-3 });
  });
});

describe('storeyFloorsOf', () => {
  const mesh = (expressId: number, y: number) => ({ expressId, positions: new Float32Array([0, y, 0, 1, y + 1, 1]), indices: new Uint32Array(0) });
  const meshes = [mesh(1, 0), mesh(2, 3), mesh(3, 3.5)];
  const hierarchy = (buildings: number) => ({ byBuilding: new Map(Array.from({ length: buildings }, (_, i) => [i, i])), elementToStorey: new Map([[1, 10], [2, 11], [3, 11]]) });

  it('reads the floor of each storey from its lowest element', () => {
    expect(storeyFloorsOf(meshes as never, hierarchy(1))).toEqual([0, 3]);
  });
  it('is null for no hierarchy and for more than one building', () => {
    expect(storeyFloorsOf(meshes as never, null)).toBeNull();
    expect(storeyFloorsOf(meshes as never, hierarchy(2))).toBeNull();
  });
});

/**
 * A foundation plan draws nothing of the ground floor overhead. Schependomlaan's foundation storey is 1 m deep (levels at
 * -1 and 0 m) and its plan cuts at -0.5 m; four ground-floor columns standing on the foundations reach -0.61 m, so the
 * ground floor's storey floor (its lowest mesh) was under the cut and the plan, scoped by the cut alone, saw the whole
 * ground floor up to the first floor (2.58 m) as overhead: 7,300 dashed lines of doors, walls and floor finishes.
 */
describe('a plan sees overhead only up to where the storey above begins', () => {
  const level = (name: string, elevation: number): ProjectLevel => ({ name, elevation, storeyGlobalIds: [name], floorY: elevation });
  const levels = [level('01', 3), level('00', 0), level('-1', -1)];
  const plan = (name: string, cutHeight: number): PlanProjectView => ({ id: name, kind: 'plan', name, cutHeight, createdAt: 0, level: levels.find((l) => l.name === name)! });
  const floors = [-1.7, -0.61, 2.58];
  const foundation = { floors, position: -0.5, axisMin: -1.7, axisMax: 12, depth: 0.5, levelFloors: planLevelFloors(plan('-1', 0.5), levels) };

  it('takes the plan\'s own level and the next one up, none on the top level', () => {
    expect(planLevelFloors(plan('-1', 0.5), levels)).toEqual({ own: -1, next: 0 });
    expect(planLevelFloors(plan('01', 1.2), levels)).toBeNull();
  });

  it('the storey above begins at its lowest mesh between the two levels, a column on the foundations included', () => {
    expect(nextStoreyFloor(floors, { own: -1, next: 0 })).toBe(-0.61);
    expect(nextStoreyFloor(floors, { own: 0, next: 3 })).toBe(2.58);
    // no storey floor between the two levels: the level above's own floor
    expect(nextStoreyFloor([-1.7, 3.3], { own: 0, next: 3 })).toBe(3);
  });

  it('a foundation plan cut under the ground floor\'s lowest mesh sees nothing of the ground floor overhead', () => {
    expect(bands(foundation).above).toBe(1e-3);
    expect(bands(foundation).below).toBe(0.5);
  });

  it('a plan whose cut is under the storey above keeps the overhead it had', () => {
    const ground = { floors, position: 1.2, axisMin: -1.7, axisMax: 12, depth: 1.2 };
    expect(bands({ ...ground, levelFloors: planLevelFloors(plan('00', 1.2), levels) }).above).toBeCloseTo(1.38, 9);
    expect(bands({ ...ground, levelFloors: planLevelFloors(plan('00', 1.2), levels) })).toEqual(bands(ground));
  });

  it('the engine\'s sheets cut a foundation plan with it', () => {
    const extent = { min: { x: 0, y: -1.7, z: 0 }, max: { x: 10, y: 12, z: 10 } };
    expect(sectionConfigFor(plan('-1', 0.5), levels, extent, floors)!.projectionAboveDepth).toBe(1e-3);
    expect(sectionConfigFor(plan('00', 1.2), levels, extent, floors)!.projectionAboveDepth).toBeCloseTo(1.38, 9);
  });

  it('an overhead height the view sets wins', () => {
    expect(bands({ ...foundation, overhead: 2 }).above).toBe(2);
  });
});
