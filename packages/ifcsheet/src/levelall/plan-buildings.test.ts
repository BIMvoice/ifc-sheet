/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * LEVELALL over two buildings whose storeys state one Elevation at floors of their own: each level is its own mark, in its own
 * column when the two are closer than a mark's height. The marks were keyed by the stated elevation, so the two shared the key
 * `level:0`, the second overwrote the first's column, and both were drawn in one column, one over the other. And a mark is named
 * by the storey whose floor it stands at, not by another building's storey whose Elevation has the same number.
 */

import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import { storeyNameOf } from '../level-names.js';
import { planLevels, type LevelsInput } from './plan.js';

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
    assert.notEqual(a.key, b.key);
    assert.notEqual(a.shape.p.x, b.shape.p.x, 'the two marks stand in two columns, not one over the other');
    // The higher is placed first, in the first column; the one too close under it takes the next column out.
    const first = at(3);
    assert.ok(first);
    assert.equal(b.shape.p.x, first.shape.p.x);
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
