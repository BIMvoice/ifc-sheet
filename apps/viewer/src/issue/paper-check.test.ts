/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What the check of the `text` way compares with (`paper-check.ts`): two texts that differ only in the ids React
 * generated are the same, and two that differ are told apart at the first character that is not the same, with what
 * stands around it in each.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { textDifference, withoutGeneratedIds } from './paper-check.js';

describe('two texts of one sheet compared', () => {
  it('texts that differ only in React\'s generated ids are the same', () => {
    const text = '<svg><clipPath id="_r_1_"/><g clip-path="url(#_r_1_)"/><clipPath id="_r_2_"/></svg>';
    const react = '<svg><clipPath id="_r_a_"/><g clip-path="url(#_r_a_)"/><clipPath id="_r_b_"/></svg>';
    assert.equal(textDifference(text, react), null);
    assert.equal(withoutGeneratedIds(text), '<svg><clipPath id="generated-id-0"/><g clip-path="url(#generated-id-0)"/><clipPath id="generated-id-1"/></svg>');
  });

  it('an id used where the other text uses another one is a difference', () => {
    // Both clip references on the first id in one text, on its own id each in the other.
    const text = '<g clip-path="url(#_r_1_)"/><g clip-path="url(#_r_1_)"/>';
    const react = '<g clip-path="url(#_r_1_)"/><g clip-path="url(#_r_2_)"/>';
    assert.notEqual(textDifference(text, react), null);
  });

  it('a difference is given by its first character, the two lengths, and about eighty characters around it in each', () => {
    const before = 'a'.repeat(500);
    const text = `${before}stroke-width="0.25"${'b'.repeat(500)}`;
    const react = `${before}strokeWidth="0.25"${'b'.repeat(500)}`;
    const where = textDifference(text, react);
    assert.ok(where);
    assert.equal(where.offset, 506);
    assert.deepEqual(where.lengths, [text.length, react.length]);
    assert.deepEqual([where.text.length, where.react.length], [80, 80]);
    assert.ok(where.text.includes('stroke-width') && where.react.includes('strokeWidth'), JSON.stringify(where));
  });

  it('a text that stops short of the other differs where it stops', () => {
    const where = textDifference('<svg><g/>', '<svg><g/></svg>');
    assert.deepEqual(where, { offset: 9, lengths: [9, 15], text: '<svg><g/>', react: '<svg><g/></svg>' });
  });
});
