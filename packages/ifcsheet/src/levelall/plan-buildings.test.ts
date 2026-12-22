/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * LEVELALL over two buildings whose storeys state one Elevation at floors of their own: each level is its own mark, in its own
 * column when the two are closer than a mark's height. The marks were keyed by the stated elevation, so the two shared the key
 * `level:0`, the second overwrote the first's column, and both were drawn in one column, one over the other. And a mark is named
 * by the storey whose floor it stands at, not by another building's storey whose Elevation has the same number.
 *
 * The key is saved with each mark (`levelAll`), so every mark LEVELALL made before keeps its key: the stated Elevation in
 * centimetres. Keyed by the floor in millimetres, FZK's Dachgeschoss became `level:2700` and every FZK elevation's drafts changed
 * (`dimall/detail.fzk.test.ts`); only a second building's mark at a key already taken now takes a suffix.
 */

import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import { storeyNameOf } from '../level-names.js';
import { makeDraft } from '../make-draft.js';
import { planLevelAll, type LevelAllInputs } from './levelall.js';
import { planLevels, type LevelsInput } from './plan.js';

/** AC20-FZK-Haus's two levels, each floor at its Elevation. */
const FZK_LEVELS = [{ name: 'Erdgeschoss', elevation: 0, floorY: 0, floorZ: 0 }, { name: 'Dachgeschoss', elevation: 2.7, floorY: 2.7, floorZ: 2.7 }];

const input: LevelsInput = {
  // Two buildings at Elevation 0: one's floor at 0.0, the other's 0.3 m higher; and the first floor of the first.
  levels: [{ name: 'Ground (A)', elevation: 0, floorY: 0 }, { name: 'Ground (B)', elevation: 0, floorY: 0.3 }, { name: 'First (A)', elevation: 3, floorY: 3 }],
  bounds: { x0: 0, y0: -0.3, x1: 12, y1: 7.4 },
  existing: [],
  taken: [],
  // 1:100: 2.5 mm text is 0.25 m, so a mark takes 0.35 m up and down, more than the 0.3 m between the two floors.
  textHeight: 0.25,
  paperUnit: 0.1,
};

describe('LEVELALL over two buildings of one stated elevation', () => {
  it('gives each floor its own key and the two close floors their own columns', () => {
    const { marks } = planLevels(input);
    const at = (y: number) => marks.find((m) => Math.abs(m.shape.p.y - y) < 1e-9);
    const a = at(0), b = at(0.3);
    assert.ok(a && b, 'a mark at each floor');
    // The lower keeps the key both had; the higher, the second at that key, takes a suffix.
    assert.equal(a.key, 'level:0');
    assert.equal(b.key, 'level:0:2');
    assert.notEqual(a.shape.p.x, b.shape.p.x, 'the two marks stand in two columns, not one over the other');
    // The higher is placed first, in the first column; the one too close under it takes the next column out.
    const first = at(3);
    assert.ok(first);
    assert.equal(b.shape.p.x, first.shape.p.x);
  });

  it('keys every level by its stated Elevation in centimetres, as before: FZK\'s Dachgeschoss is level:270', () => {
    assert.deepEqual(planLevels({ ...input, levels: FZK_LEVELS }).marks.map((m) => m.key).sort(), ['level:0', 'level:270', 'top']);
    // A floor away from its Elevation (a model placed at 250 m, its marks read above its ±0.00) keeps the Elevation's key too.
    const placed = FZK_LEVELS.map((l) => ({ ...l, floorZ: l.floorZ + 250 }));
    assert.deepEqual(planLevels({ ...input, levels: placed }).marks.map((m) => m.key).sort(), ['level:0', 'level:270', 'top']);
  });

  it('names a mark by the floor it stands at before any storey\'s Elevation', () => {
    // House B's First, 4.5 m up the slope, states Elevation 3 too and comes first (the higher floor); the mark is at House A's.
    const levels = [{ name: 'First (House B)', elevation: 3, floorY: 7.5 }, { name: 'First (House A)', elevation: 3, floorY: 3 }];
    assert.equal(storeyNameOf({ value: 3 }, levels), 'First (House A)');
    assert.equal(storeyNameOf({ value: 7.5 }, levels), 'First (House B)');
    // A number that is no floor but a storey's Elevation (a plan's mark) is still named by it.
    assert.equal(storeyNameOf({ value: 3 }, [{ name: 'First', elevation: 3, floorY: 253 }]), 'First');
  });
});

describe('a level mark saved before this change', () => {
  it('is recognised on a rerun: FZK\'s Dachgeschoss, saved with level:270, gets no second mark', () => {
    let n = 0;
    const inputs: LevelAllInputs = {
      // An elevation of the house, 12 m wide, its ridge at 6.5 m; the drawing's y is the height.
      kind: 'elevation', elements: [{ ring: [{ x: 0, y: 0 }, { x: 12, y: 0 }, { x: 12, y: 6.5 }, { x: 0, y: 6.5 }] }], levels: FZK_LEVELS,
      existing: [], rectsOf: () => [], placement: { viewId: 'v', layerId: 'l', textHeight: 0.25, textStyle: 'Standard', dimStyle: 'Standard', paperUnit: 0.1 },
      styled: () => ({}), newId: () => `m${++n}`,
    };
    // The mark as LEVELALL saved it before: at the Dachgeschoss floor, keyed by its Elevation in centimetres.
    const saved = makeDraft({ type: 'level', p: { x: 14, y: 2.7 }, value: 2.7, height: 0.25, ref: { at: { x: 12, y: 2.7 } }, showName: true }, { id: 'saved', viewId: 'v', layerId: 'l', params: { levelAll: 'level:270' } });
    const again = planLevelAll({ ...inputs, existing: [saved] });
    assert.deepEqual(again.add.map((d) => d.params.levelAll).sort(), ['level:0', 'top']);
    assert.equal(again.messages[0].params?.already, 1);
    // And a run on a view with no marks makes that key again, so the saved mark and a new run's agree.
    assert.ok(planLevelAll(inputs).add.some((d) => d.params.levelAll === 'level:270'));
  });
});
