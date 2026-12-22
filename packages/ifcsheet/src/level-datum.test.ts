/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The project's ±0.00 a level mark reads from (`projectDatum`), and the two readings every level-mark path goes through: a level's
 * floor (`levelMarkFloor`, a plan's mark) and a point of a section or elevation (`levelMarkAt`). Without a model file or the wasm
 * runtime, so CI runs it; the same case on a real model is `level-marks-datum.test.ts`.
 */

import { createSectionConfig } from '@ifc-lite/drawing-2d';
import type { RenderFrameInfo } from '@ifc-lite/geometry/world-frame';
import { describe, expect, it } from 'vitest';
import type { ProjectLevel } from './document.js';
import { groundLevelY } from './ground.js';
import { groundLevelOf, levelMarkAt, levelMarkFloor, projectDatum } from './level-datum.js';
import { storeyNameOf } from './level-names.js';
import { levelHeightAt } from './model-height.js';

/** A section across x: the drawing's y is the meshes' height. */
const plane = createSectionConfig('z', 0).plane;
/** The site at Z 131.2, the meshes rebased by an RTC offset of that Z. */
const frame: RenderFrameInfo = { originShift: { x: 0, y: 0, z: 0 }, wasmRtcOffset: { x: 500000, y: 6000000, z: 131.2 } };
const ground: ProjectLevel = { name: 'Ground', elevation: 0, storeyGlobalIds: ['G'], floorY: 0, floorZ: 131.2 };
const first: ProjectLevel = { name: 'First', elevation: 3, storeyGlobalIds: ['F'], floorY: 3, floorZ: 134.2 };
const basement: ProjectLevel = { name: 'Basement', elevation: -3, storeyGlobalIds: ['B'], floorY: -3, floorZ: 128.2 };
const levels = [first, ground, basement];

describe('the project\'s ±0.00', () => {
  it('is the ground storey\'s floor less its Elevation: a site placed at 131.2 m', () => {
    expect(groundLevelOf(levels)).toBe(ground);
    expect(projectDatum(levels)).toBeCloseTo(131.2, 9);
  });

  it('marks read from it on a plan and on a section alike: ±0.00, +3.00, -3.00', () => {
    // Before: a plan read the Elevations, a section the model heights 131.2, 134.2 and 128.2.
    expect(levels.map((l) => levelMarkFloor(l, levels))).toEqual([3, 0, -3]);
    for (const [y, mark] of [[0, 0], [3, 3], [-3, -3]] as const) expect(levelMarkAt(plane, { x: 0, y }, frame, levels)).toBeCloseTo(mark, 9);
    expect(storeyNameOf({ value: 0 }, levels)).toBe('Ground');
    expect(storeyNameOf({ value: -3 }, levels)).toBe('Basement');
  });

  it('a model whose ground floor is at its model\'s 0 reads its heights bit for bit', () => {
    const near = levels.map((l) => ({ ...l, floorZ: l.floorY }));
    expect(projectDatum(near)).toBe(0);
    const p = { x: 0, y: 2.5 };
    expect(levelMarkAt(plane, p, null, near)).toBe(levelHeightAt(plane, p, null));
    expect(levelMarkAt(plane, p, null, near)).toBeCloseTo(2.5, 9);
  });

  it('none when no level knows its floor as a model height: the height as it is', () => {
    const bare = levels.map(({ floorZ: _z, ...l }) => l);
    expect(projectDatum(bare)).toBeNull();
    expect(levelMarkAt(plane, { x: 0, y: 2.5 }, frame, bare)).toBeCloseTo(133.7, 9);
    expect(levelMarkFloor({ name: 'Loose', elevation: 6, storeyGlobalIds: [] }, bare)).toBe(6);
  });

  it('a level made without its floor stands on ±0.00 and reads its Elevation', () => {
    expect(levelMarkFloor({ name: 'Added', elevation: 6, storeyGlobalIds: [] }, levels)).toBe(6);
  });
});

describe('a ground floor off its Elevation by float noise', () => {
  // A placement chain's rounding, not a height: 0.1 * 3 - 0.3 is 5.6e-17. A model at the origin must read its heights as it did
  // before there was a datum, bit for bit (`detail.fzk.test.ts` pins FZK's elevations), and its ground floor ±0.00, not -0.00.
  const noise = 0.1 * 3 - 0.3;
  const g: ProjectLevel = { name: 'Ground', elevation: 0, storeyGlobalIds: ['G'], floorY: noise, floorZ: noise };
  const f: ProjectLevel = { name: 'First', elevation: 3, storeyGlobalIds: ['F'], floorY: 3, floorZ: 3 };

  it('is the datum 0, and a section reads the model height as it is', () => {
    expect(noise).not.toBe(0);
    expect(projectDatum([f, g])).toBe(0);
    for (const y of [0, 1e-3, 2.5]) expect(levelMarkAt(plane, { x: 0, y }, null, [f, g])).toBe(levelHeightAt(plane, { x: 0, y }, null));
  });

  it('a ground floor a millimetre off its Elevation is a datum', () => {
    expect(projectDatum([f, { ...g, floorY: 0.001, floorZ: 0.001 }])).toBeCloseTo(0.001, 12);
  });
});

describe('two buildings at their own datums, one level list', () => {
  // House B's floors 4.5 m over House A's, both at Elevation 0 and 3; the higher floor first, as `levelsFromStoreys` orders them.
  const a0: ProjectLevel = { name: 'Ground (House A)', elevation: 0, storeyGlobalIds: ['a0'], floorY: 0, floorZ: 0 };
  const a1: ProjectLevel = { name: 'First (House A)', elevation: 3, storeyGlobalIds: ['a1'], floorY: 3, floorZ: 3 };
  const b0: ProjectLevel = { name: 'Ground (House B)', elevation: 0, storeyGlobalIds: ['b0'], floorY: 4.5, floorZ: 4.5 };
  const b1: ProjectLevel = { name: 'First (House B)', elevation: 3, storeyGlobalIds: ['b1'], floorY: 7.5, floorZ: 7.5 };
  const both = [b1, a1, b0, a0];

  it('the ground storey is the lower building\'s, whatever the order', () => {
    expect(groundLevelOf(both)).toBe(a0);
    expect(groundLevelOf([...both].reverse())).toBe(a0);
    expect(projectDatum(both)).toBe(0);
  });

  it('a section through both prints A\'s floors ±0.00 and +3.00 and B\'s +4.50 and +7.50, and their plans the same', () => {
    for (const y of [0, 3, 4.5, 7.5]) expect(levelMarkAt(plane, { x: 0, y }, null, both)).toBeCloseTo(y, 9);
    expect(both.map((l) => levelMarkFloor(l, both))).toEqual([7.5, 3, 4.5, 0]);
  });

  it('the facade\'s ground line stands at the same ground storey: House A\'s floor, not House B\'s', () => {
    // Before: the first of the two in the list, House B's, at 4.5, with House A's ground floor drawn hidden below it.
    expect(groundLevelY(both)).toBe(0);
  });
});
