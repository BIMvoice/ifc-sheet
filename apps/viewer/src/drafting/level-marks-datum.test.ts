/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * In the app, a level mark reads a height relative to the project's ±0.00 on a plan as on a section or elevation: the model height
 * less the datum, the ground storey's floor less its Elevation (`levelMarkAt`, `levelMarkFloor`, the engine's, which its LEVELALL
 * reads too). The app's readings: `viewInputs().levelAt`, which LEVEL and LEVELALL read, and `levelResolverFor`, which re-settles a
 * placed mark and is what the sheet, its PDF and its DXF print.
 *
 * A georeferenced model that keeps its altitude in its placement: the site at Z 131.2, Ground at Elevation 0 and First at 3, so the
 * floors are 131.2 and 134.2 m as heights of the model, and the wasm pass rebased the meshes by an RTC offset whose Z is 131.2 (the
 * floors at 0 and 3 in the drawing). The plan's mark at Ground read ±0.00 (its Elevation) where the elevation's at the same floor
 * read +131.20. Both now read ±0.00, and every `equal` on a section height below breaks without the datum.
 *
 * Two buildings at their own datums, one level list (the staggered case): House A's Ground at floor 0, House B's 4.5 m up the slope,
 * both at Elevation 0. The one datum is the ground storey of the list, the lower of the two (`groundLevelOf`), House A's, so a
 * section through both prints House A's floors ±0.00 and +3.00 and House B's +4.50 and +7.50, and the plan of House B's Ground
 * prints +4.50 where its Elevation is 0.
 */

import '@/test/setup-dom.js';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { SectionPlaneConfig } from '@ifc-lite/drawing-2d';
import type { RenderFrameInfo } from '@ifc-lite/geometry/world-frame';
import { planLevelAll, storeyNameOf } from '@bimvoice/ifcsheet';
import type { ElevationProjectView, PlanProjectView, ProjectLevel } from '@/project/types';
import { levelResolverFor } from './level-resolver';
import { viewInputs } from './view-inputs';

/** The frame of the rebased model: no origin shift of its own, the site's altitude in the RTC offset's Z (IFC axes, Z up). */
const frame: RenderFrameInfo = { originShift: { x: 0, y: 0, z: 0 }, wasmRtcOffset: { x: 500000, y: 6000000, z: 131.2 } };
const ground: ProjectLevel = { name: 'Ground', elevation: 0, storeyGlobalIds: ['G'], floorY: 0, floorZ: 131.2 };
const first: ProjectLevel = { name: 'First', elevation: 3, storeyGlobalIds: ['F'], floorY: 3, floorZ: 134.2 };
const levels = [first, ground];
const south: ElevationProjectView = { id: 'e', name: 'South', kind: 'elevation', direction: 'south', createdAt: 0 };
const planOf = (level: ProjectLevel): PlanProjectView => ({ id: `p-${level.name}`, name: level.name, kind: 'plan', level, cutHeight: 1.2, createdAt: 0 });
/** An elevation's plane: drawing x along world x, drawing y the world's (render frame) y. */
const plane: SectionPlaneConfig = { axis: 'z', position: 0, flipped: false };

const round = (v: number): number => Math.round(v * 100) / 100;

describe('level marks read from the project\'s ±0.00', () => {
  it('a section or elevation reads ±0.00 and +3.00 at the floors, through the resolver and levelAt alike', () => {
    const resolve = levelResolverFor(south, levels, plane, frame);
    const { levelAt } = viewInputs({ view: south, drawing: null, entities: [], plane, levels, frame });
    for (const [y, height] of [[0, 0], [3, 3], [3.3, 3.3]] as const) {
      const p = { x: 0, y };
      assert.equal(round(resolve({ at: p })!), height, `the resolver at drawing y ${y}`);
      assert.equal(round(levelAt(p)), height, `levelAt at drawing y ${y}`);
    }
  });

  it('a plan reads its storey from the same ±0.00: Ground ±0.00, First +3.00', () => {
    for (const [level, height] of [[ground, 0], [first, 3]] as const) {
      const view = planOf(level);
      const { levelAt } = viewInputs({ view, drawing: null, entities: [], plane: undefined, levels, frame });
      assert.equal(levelAt({ x: 0, y: 0 }), height, `levelAt on the plan of ${level.name}`);
      assert.equal(levelResolverFor(view, levels, undefined, frame)({ at: { x: 0, y: 0 }, storey: level.storeyGlobalIds[0] }), height, `the resolver on the plan of ${level.name}`);
    }
  });

  it('LEVELALL with the app\'s reading marks the floors ±0.00 and +3.00 and names them', () => {
    const { levelAt } = viewInputs({ view: south, drawing: null, entities: [], plane, levels, frame });
    let n = 0;
    const { add } = planLevelAll({
      kind: 'elevation', elements: [{ ring: [{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 8, y: 3.3 }, { x: 0, y: 3.3 }] }], levels, existing: [], rectsOf: () => [],
      heightAt: levelAt, placement: { viewId: 'e', layerId: 'l', textHeight: 0.25, textStyle: 'Standard', dimStyle: 'Standard', paperUnit: 0.1 },
      styled: () => ({}), newId: () => `m${++n}`,
    });
    const marks = add.flatMap((d) => (d.shape.type === 'level' ? [d.shape] : []));
    // Before: 131.2, 134.2 and 134.5.
    assert.deepEqual(marks.map((m) => round(m.value)).sort((a, b) => a - b), [0, 3, 3.3]);
    const names = new Map(marks.map((m) => [round(m.value), storeyNameOf(m, levels)]));
    assert.equal(names.get(0), 'Ground');
    assert.equal(names.get(3), 'First');
    assert.equal(names.get(3.3), null);
  });

  it('two buildings at their own datums read from the lower one\'s ground floor', () => {
    const a0: ProjectLevel = { name: 'Ground (House A)', elevation: 0, storeyGlobalIds: ['a0'], floorY: 0, floorZ: 0, buildingKey: 'f#14' };
    const a1: ProjectLevel = { name: 'First (House A)', elevation: 3, storeyGlobalIds: ['a1'], floorY: 3, floorZ: 3, buildingKey: 'f#14' };
    const b0: ProjectLevel = { name: 'Ground (House B)', elevation: 0, storeyGlobalIds: ['b0'], floorY: 4.5, floorZ: 4.5, buildingKey: 'f#26' };
    const b1: ProjectLevel = { name: 'First (House B)', elevation: 3, storeyGlobalIds: ['b1'], floorY: 7.5, floorZ: 7.5, buildingKey: 'f#26' };
    // The order `levelsFromStoreys` gives: the higher floor first at one Elevation, so House B's Ground comes before House A's.
    const both = [b1, a1, b0, a0];
    const { levelAt } = viewInputs({ view: south, drawing: null, entities: [], plane, levels: both, frame: null });
    assert.deepEqual([0, 3, 4.5, 7.5].map((y) => round(levelAt({ x: 0, y }))), [0, 3, 4.5, 7.5]);
    const onPlan = (level: ProjectLevel) => viewInputs({ view: planOf(level), drawing: null, entities: [], plane: undefined, levels: both, frame: null }).levelAt({ x: 0, y: 0 });
    assert.equal(onPlan(a0), 0);
    assert.equal(onPlan(b0), 4.5);
    assert.equal(onPlan(b1), 7.5);
    assert.equal(storeyNameOf({ value: 4.5 }, both), 'Ground (House B)');
  });
});
