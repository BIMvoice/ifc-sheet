/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, expect, it } from 'vitest';
import { reflowText } from './label-reflow.js';

describe('a room tag laid out for a narrow room', () => {
  it('breaks the name between words and keeps the area with its unit', () => {
    expect(reflowText('Bucatarie ap.3\n9.86 m²', 'narrow')).toBe('Bucatarie\nap.3\n9.86 m²');
    // The area is the widest piece here: it stays whole, and the name needs no break.
    expect(reflowText('Lift\n2.68 m²', 'narrow')).toBe('Lift\n2.68 m²');
  });

  it('runs every line on into one, for an upright tag', () => {
    expect(reflowText('3\nBad\n12.13 m²', 'one-line')).toBe('3 Bad 12.13 m²');
  });
});
