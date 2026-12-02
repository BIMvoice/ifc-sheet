/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** DIMALL on a facade onto a courtyard: what stands far in front of it (tags of the other wings) must not send its strings far out on the sheet. */

import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import { planDimensions } from './plan.js';
import { house } from './fixture.js';

const settings = { paperUnit: 0.1, textHeight: 0.25 };
const south = (plan: ReturnType<typeof planDimensions>) => plan.strings.filter((s) => Math.round(s.outward.y) === -1);

describe('a tag far in front of a facade', () => {
  it('does not push its strings out: they stand at the first offset, 20 mm from the facade', () => {
    // A tag 11 m south of the south wall, across a courtyard (110 mm on paper), is not in front of it.
    const plan = planDimensions(house(), { ...settings, clear: [{ x0: 4, y0: -12, x1: 6, y1: -11 }] });
    assert.deepEqual(south(plan).map((s) => +(s.offset / 0.1).toFixed(6)), [20, 28, 36]);
    assert.equal(plan.droppedStrings, 0);
  });

  it('leaves the facade out, counted, when something close in front fills the way and its strings cannot stand within reach', () => {
    const plan = planDimensions(house(), { ...settings, clear: [{ x0: 4, y0: -9, x1: 6, y1: -2.5 }] });
    assert.equal(south(plan).length, 0);
    assert.equal(plan.droppedStrings, 3);
  });

  it('still pushes the strings past a tag that stands in front, within reach', () => {
    const plan = planDimensions(house(), { ...settings, clear: [{ x0: 4, y0: -3, x1: 6, y1: -2.5 }] });
    assert.ok(south(plan)[0].offset / 0.1 > 28);
  });
});
