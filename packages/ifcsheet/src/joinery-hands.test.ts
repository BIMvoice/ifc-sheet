/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, expect, it } from 'vitest';
import { doorHandOf, handsText, type DoorHand } from './joinery-hands.js';

const op = (o: string) => `<${o}>`;
const text = (...hands: (DoorHand | undefined)[]) => handsText(hands.map((hand) => ({ hand })), { op });

describe('the opening of a group of doors of one size', () => {
  it('is its hand by name when every door has the same', () => {
    expect(text('swing-left', 'swing-left')).toBe('<swing-left>');
  });

  it('counts the doors of each hand, and the ones whose hand the model does not state', () => {
    expect(text('swing-left', 'swing-right', 'swing-right', 'swing-left', 'swing-right')).toBe('right 3 / left 2');
    expect(text('swing-right', 'swing-left', undefined)).toBe('right 1 / left 1 / not known 1');
    expect(text('swing-left', undefined)).toBe('left 1 / not known 1');
  });

  it('names a double-acting door in full and says a door without a hand is another kind', () => {
    expect(text('swing-right', 'double-acting-left', 'other')).toBe('right 1 / <double-acting-left> 1 / other 1');
  });

  it('is nothing when no door has a hand', () => {
    expect(text('other', undefined)).toBeNull();
    expect(text()).toBeNull();
  });

  it('reads a stated operation: a sliding door has no hand, a door that states none is not known', () => {
    expect(doorHandOf({ hinge: 'right', doubleActing: true })).toBe('double-acting-right');
    expect(doorHandOf({ hinge: null, doubleActing: false })).toBe('other');
    expect(doorHandOf(null)).toBeUndefined();
  });
});
