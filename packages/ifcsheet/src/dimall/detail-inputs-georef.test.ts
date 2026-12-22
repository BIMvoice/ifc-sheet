/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The floors a detail of a section measures its sills from, for a model far from the origin. A level mark on a section reads a
 * height above the project's ±0.00 (`levelMarkAt`: the render height plus what the geometry pass took off, less the ground storey's
 * floor below its Elevation), so the floors must be read in that frame too (`floorAboveDatum`). Both callers (the app's DIMALL and
 * the headless annotate) handed the storeys' stated Elevations against heights of the model: with the site at Z 131.2 and storeys at
 * Elevation 0 and 3, the floors landed 131.2 m below the drawing, and a detail found no floor in its crop.
 */

import { createSectionConfig } from '@ifc-lite/drawing-2d';
import type { RenderFrameInfo } from '@ifc-lite/geometry/world-frame';
import { describe, expect, it } from 'vitest';
import type { ProjectLevel } from '../document.js';
import { levelMarkAt } from '../level-datum.js';
import { detailInputsOf } from './detail-inputs.js';

/** The wasm pass rebased the model: no origin shift of its own, the site's height in the RTC offset's Z (IFC axes, Z up). */
const frame: RenderFrameInfo = { originShift: { x: 0, y: 0, z: 0 }, wasmRtcOffset: { x: 0, y: 0, z: 131.2 } };
/** Two storeys at Elevation 0 and 3: their floors at 0 and 3 in the meshes' frame, 131.2 and 134.2 in the model. */
const levels: ProjectLevel[] = [
  { name: 'First', elevation: 3, storeyGlobalIds: ['F'], floorY: 3, floorZ: 134.2 },
  { name: 'Ground', elevation: 0, storeyGlobalIds: ['G'], floorY: 0, floorZ: 131.2 },
];
/** A section across x: the drawing's y is the meshes' height. */
const plane = createSectionConfig('z', 0).plane;

describe('a detail of a section of a model far from the origin', () => {
  it('finds its floors where the section draws them, at 0 and 3 in the drawing', () => {
    const inputs = detailInputsOf({ min: { x: 0, y: -0.5 }, max: { x: 2, y: 3.5 } }, 'section', (p) => levelMarkAt(plane, p, frame, levels), levels);
    expect(inputs.up).toBe(1);
    expect(inputs.floors).toHaveLength(2);
    expect(inputs.floors?.[0]).toBeCloseTo(3, 9);
    expect(inputs.floors?.[1]).toBeCloseTo(0, 9);
  });

  it('a model near the origin keeps its floors where they were', () => {
    const near = levels.map((l) => ({ ...l, floorZ: l.floorY }));
    const inputs = detailInputsOf({ min: { x: 0, y: -0.5 }, max: { x: 2, y: 3.5 } }, 'section', (p) => levelMarkAt(plane, p, null, near), near);
    expect(inputs.floors).toEqual([3, 0]);
  });
});
