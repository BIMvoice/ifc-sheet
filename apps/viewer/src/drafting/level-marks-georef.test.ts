/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A level mark on an elevation or a section of a model far from the origin reads the height of the model, in the app as in the
 * engine. The wasm geometry pass moves such a model by its RTC offset, Z included (the median Z of the sampled placements,
 * `rtc_offset_from_translations`), so a mesh's y is `ifcZ - originShift.y - rtc.z` and the drawing's y is that too.
 *
 * Here: a model rebased by an offset whose Z is -3 m (the frame `openModel` gives the engine test of the same case,
 * `packages/ifcsheet/src/level-marks-georeferenced.test.ts`), Nivel 1 at Elevation -3.0 and Nivel 2 at 0.0, a building 3.3 m high.
 * In the render frame the floors are at y = 0 and 3 and the top at 3.3. The app's readings (`levelResolverFor`, which re-settles a
 * placed mark, and `viewInputs().levelAt`, which LEVEL and LEVELALL read) and the engine's (`levelMarkAt`, `annotate/headless.ts`)
 * give -3.00, 0.00 and +0.30: Nivel 2 is the ground storey, its floor at its Elevation, so the project's ±0.00 is the model's 0. Before the fix the app read the drawing's y: 0.00, +3.00, +3.30, and every `equal` on a height below
 * breaks.
 */

import '@/test/setup-dom.js';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { SectionPlaneConfig } from '@ifc-lite/drawing-2d';
import type { RenderFrameInfo } from '@ifc-lite/geometry/world-frame';
import { levelMarkAt, planLevelAll, storeyNameOf } from '@bimvoice/ifcsheet';
import type { ElevationProjectView, ProjectLevel } from '@/project/types';
import { levelResolverFor } from './level-resolver';
import { viewInputs } from './view-inputs';

const RTC_Z = -3;
/** The frame of a model the wasm pass rebased: no origin shift of its own, the offset in IFC axes (Z up). */
const georeferenced: RenderFrameInfo = { originShift: { x: 0, y: 0, z: 0 }, wasmRtcOffset: { x: 500000, y: 6000000, z: RTC_Z } };
// The levels as `storeysOf` gives them for that model: `floorY` in the render frame, `floorZ` the model's height of the storey's placement.
const nivel1: ProjectLevel = { name: 'Nivel 1', elevation: -3, storeyGlobalIds: ['N1'], floorY: 0, floorZ: -3 };
const nivel2: ProjectLevel = { name: 'Nivel 2', elevation: 0, storeyGlobalIds: ['N2'], floorY: 3, floorZ: 0 };
const levels = [nivel1, nivel2];
const south: ElevationProjectView = { id: 'e', name: 'South', kind: 'elevation', direction: 'south', createdAt: 0 };
/** An elevation's plane: drawing x along world x, drawing y the world's (render frame) y. */
const plane: SectionPlaneConfig = { axis: 'z', position: 0, flipped: false };

const round = (v: number): number => Math.round(v * 100) / 100;

describe('level marks on an elevation of a model far from the origin', () => {
  it('the app reads each point as a height of the model, as the engine does', () => {
    const resolve = levelResolverFor(south, levels, plane, georeferenced);
    const { levelAt } = viewInputs({ view: south, drawing: null, entities: [], plane, levels, frame: georeferenced });
    for (const [y, height] of [[0, -3], [3, 0], [3.3, 0.3]] as const) {
      const p = { x: 0, y };
      assert.equal(round(resolve({ at: p })!), height, `the resolver at drawing y ${y}`);
      assert.equal(round(levelAt(p)), height, `levelAt at drawing y ${y}`);
      assert.equal(round(levelMarkAt(plane, p, georeferenced, levels)), height, `the engine at drawing y ${y}`);
    }
  });

  it('LEVELALL with the app\'s reading marks the storeys at their Elevation and names them', () => {
    const { levelAt } = viewInputs({ view: south, drawing: null, entities: [], plane, levels, frame: georeferenced });
    let n = 0;
    const { add } = planLevelAll({
      kind: 'elevation', elements: [{ ring: [{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 8, y: 3.3 }, { x: 0, y: 3.3 }] }], levels, existing: [], rectsOf: () => [],
      heightAt: levelAt, placement: { viewId: 'e', layerId: 'l', textHeight: 0.25, textStyle: 'Standard', dimStyle: 'Standard', paperUnit: 0.1 },
      styled: () => ({}), newId: () => `m${++n}`,
    });
    const marks = add.flatMap((d) => (d.shape.type === 'level' ? [d.shape] : []));
    assert.deepEqual(marks.map((m) => round(m.value)).sort((a, b) => a - b), [-3, 0, 0.3]);
    const names = new Map(marks.map((m) => [round(m.value), storeyNameOf(m, levels)]));
    assert.equal(names.get(-3), 'Nivel 1');
    assert.equal(names.get(0), 'Nivel 2');
    assert.equal(names.get(0.3), null);
  });

  it('a model near the origin reads its drawing\'s y, as before', () => {
    const near = levelResolverFor(south, [{ ...nivel1, floorY: -3, floorZ: -3 }], plane, { originShift: { x: 0, y: 0, z: 0 } });
    assert.equal(near({ at: { x: 0, y: -3 } }), -3);
    assert.equal(levelResolverFor(south, levels, plane)({ at: { x: 0, y: 2.5 } }), 2.5);
    const { levelAt } = viewInputs({ view: south, drawing: null, entities: [], plane, levels, frame: null });
    assert.equal(levelAt({ x: 0, y: 2.5 }), 2.5);
  });
});
