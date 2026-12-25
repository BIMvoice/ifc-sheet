/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** A name or a figure a section line runs through has paper behind it; one beside the line has none. */

import { describe, expect, it } from 'vitest';
import type { EntityShape } from '../draft-types.js';
import { tableMeasure } from './measure.js';
import { maskedOver } from './over-lines.js';

const H = 0.25;
const name: EntityShape = { type: 'text', p: { x: 0, y: 0 }, text: 'Lift\n2.68 m²', height: H, rotation: 0 };
/** A width of 1.00 m: its figure stands over the middle of its line, x 0.27 to 0.73. */
const door: EntityShape = { type: 'dimension', variant: 'aligned', a: { x: 0, y: 0 }, b: { x: 1, y: 0 }, at: { x: 0.5, y: 0 }, height: H };
const upright = (x: number) => [{ a: { x, y: -9 }, b: { x, y: 9 } }];
const mask = (s: EntityShape) => (s as { mask?: true }).mask;

describe('a text on a line across the plan', () => {
  it('a name the line runs through has paper behind it, one beside the line is as it was', () => {
    expect(mask(maskedOver(name, upright(0.4), tableMeasure))).toBe(true);
    expect(maskedOver(name, upright(1.5), tableMeasure)).toBe(name);
  });

  it('a figure the line runs through has paper behind it; a line through its dimension line beside the figure needs none', () => {
    expect(mask(maskedOver(door, upright(0.5), tableMeasure))).toBe(true);
    expect(maskedOver(door, upright(0.1), tableMeasure)).toBe(door);
  });

  it('loses its paper when no line runs through it any more', () => {
    expect(maskedOver({ ...name, mask: true } as EntityShape, upright(1.5), tableMeasure)).toEqual(name);
  });

  it('a tag in a frame keeps what its own rule gave it', () => {
    const tag = { ...name, frame: 'box' } as EntityShape;
    expect(maskedOver(tag, upright(0.4), tableMeasure)).toBe(tag);
  });
});
