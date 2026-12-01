/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** SELECTSIMILAR's rule (#981), per kind of entity: what makes two objects "like" one another, and what the choices add. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SIMILAR, selectablePool, similarTo } from './select-similar';
import type { DraftEntity, DraftLayer, DraftParamValue, EntityShape } from './types';

const P = { x: 0, y: 0 };
let n = 0;
const mk = (shape: EntityShape, params: Record<string, DraftParamValue> = {}, layerId = '0'): DraftEntity => ({ id: `e${++n}`, viewId: 'v', layerId, shape, params });
const layer = (id: string, extra: Partial<DraftLayer> = {}): DraftLayer => ({ id, name: id, color: '#000', visible: true, locked: false, ...extra });
const LAYERS = [layer('0'), layer('A'), layer('hid', { lineType: 'dashed' })];
const ids = (list: DraftEntity[]) => list.map((e) => e.id);
const hatch = (pattern: string, extra: object = {}): EntityShape => ({ type: 'hatch', loops: [], pattern, scale: 1, angle: 0, ...extra });
const text = (t: string): EntityShape => ({ type: 'text', p: P, text: t, height: 0.25, rotation: 0 });

describe('select similar, by default: the kind and what makes it that thing', () => {
  it('a hatch takes the hatches of its pattern, not those of another pattern', () => {
    const a = mk(hatch('ANSI31')); const b = mk(hatch('ANSI31')); const c = mk(hatch('BRICK')); const wall = mk({ type: 'line', a: P, b: P });
    assert.deepEqual(ids(similarTo([a], [a, b, c, wall], LAYERS)), ids([a, b]));
  });

  it('an opaque masking fill is not a hatch of the same pattern', () => {
    const a = mk(hatch('SOLID')); const mask = mk(hatch('SOLID', { opaque: true, fill: '#fff' }));
    assert.deepEqual(ids(similarTo([a], [a, mask], LAYERS)), [a.id]);
  });

  it('a text takes the texts of its text style, whatever they say', () => {
    const a = mk(text('one'), { textStyle: 'title' }); const b = mk(text('two'), { textStyle: 'title' }); const c = mk(text('three')); const d = mk(text('four'), { textStyle: 'standard' });
    assert.deepEqual(ids(similarTo([a], [a, b, c, d], LAYERS)), ids([a, b]));
    assert.deepEqual(ids(similarTo([c], [a, b, c, d], LAYERS)), ids([c, d]), 'no style is the standard style');
  });

  it('a dimension takes the dimensions of its style, a radial one included, and no text', () => {
    const dim = (params: Record<string, DraftParamValue>) => mk({ type: 'dimension', variant: 'aligned', a: P, b: P, at: P, height: 0.25 }, params);
    const a = dim({ dimStyle: 'fine' }); const b = mk({ type: 'radial', c: P, r: 1, at: P, diameter: false, height: 0.25 }, { dimStyle: 'fine' }); const c = dim({}); const t = mk(text('x'), { dimStyle: 'fine' });
    assert.deepEqual(ids(similarTo([a], [a, b, c, t], LAYERS)), ids([a, b]));
  });

  it('a tag takes the tags of its type, not a label of that type and not a plain text', () => {
    const leader = (params: Record<string, DraftParamValue>) => mk({ type: 'leader', pts: [P, P], text: '1', height: 0.25 }, params);
    const door = leader({ tagOf: 'G1', atype: 'door-tag' }); const door2 = leader({ tagOf: 'G2', atype: 'door-tag' }); const room = leader({ tagOf: 'G3', atype: 'room-tag' });
    const label = mk(text('Room'), { labelOf: 'G4', atype: 'door-tag' }); const note = mk({ type: 'leader', pts: [P, P], text: 'note', height: 0.25 });
    assert.deepEqual(ids(similarTo([door], [door, door2, room, label, note], LAYERS)), ids([door, door2]));
  });

  it('a label takes the labels of its type', () => {
    const lab = (atype: string) => mk(text('Room'), { labelOf: 'G', atype });
    const a = lab('room'); const b = lab('room'); const c = lab('area');
    assert.deepEqual(ids(similarTo([a], [a, b, c, mk(text('x'))], LAYERS)), ids([a, b]));
  });

  it('a line takes the lines of its layer and line type: a polyline, an arc and a circle count as lines', () => {
    const a = mk({ type: 'line', a: P, b: P }); const poly = mk({ type: 'polyline', pts: [P, P], closed: false });
    const arc = mk({ type: 'arc', c: P, r: 1, start: 0, end: 1 }); const other = mk({ type: 'line', a: P, b: P }, {}, 'A');
    const dashed = mk({ type: 'line', a: P, b: P }, { 'o.lineType': 'dashed' });
    assert.deepEqual(ids(similarTo([a], [a, poly, arc, other, dashed], LAYERS)), ids([a, poly, arc]));
  });

  it('a line takes the line type its layer gives, as one of its own', () => {
    const onDashedLayer = mk({ type: 'line', a: P, b: P }, {}, 'hid'); const own = mk({ type: 'line', a: P, b: P }, { 'o.lineType': 'dashed' }, 'hid');
    assert.deepEqual(ids(similarTo([onDashedLayer], [onDashedLayer, own], LAYERS)), ids([onDashedLayer, own]));
  });

  it('a symbol takes the instances of its symbol; a level mark takes the level marks', () => {
    const sym = (symbolId: string) => mk({ type: 'symbol', symbolId, p: P, scale: 1, rotation: 0 });
    const a = sym('north'); const b = sym('north'); const c = sym('scale');
    assert.deepEqual(ids(similarTo([a], [a, b, c], LAYERS)), ids([a, b]));
    const lv = (v: number) => mk({ type: 'level', p: P, value: v, height: 0.25 });
    assert.equal(similarTo([lv(1)], [lv(1), lv(2), a], LAYERS).length, 2);
  });
});

describe('select similar, the choices', () => {
  const a = mk(hatch('ANSI31'), {}, 'A'); const b = mk(hatch('ANSI31'), {}, '0'); const c = mk(hatch('BRICK'), {}, 'A');

  it('KIND alone (the property off) takes every hatch', () => {
    assert.deepEqual(ids(similarTo([a], [a, b, c], LAYERS, { ...DEFAULT_SIMILAR, property: false })), ids([a, b, c]));
  });

  it('LAYER adds the same layer', () => {
    assert.deepEqual(ids(similarTo([a], [a, b, c], LAYERS, { ...DEFAULT_SIMILAR, layer: true })), [a.id]);
    assert.deepEqual(ids(similarTo([a], [a, b, c], LAYERS, { property: false, layer: true, text: false })), ids([a, c]));
  });

  it('TEXT adds the same words, for a kind that has words', () => {
    const x = mk(text('Kitchen')); const y = mk(text('Kitchen')); const z = mk(text('Hall'));
    assert.deepEqual(ids(similarTo([x], [x, y, z], LAYERS, { ...DEFAULT_SIMILAR, text: true })), ids([x, y]));
    assert.equal(similarTo([a], [a, b], LAYERS, { ...DEFAULT_SIMILAR, text: true }).length, 2, 'a hatch has no words to compare');
  });

  it('several chosen objects take the objects like any of them', () => {
    assert.deepEqual(ids(similarTo([a, c], [a, b, c], LAYERS)), ids([a, b, c]));
  });
});

describe('what select similar may take', () => {
  it('only entities on visible, unlocked layers', () => {
    const layers = [layer('0'), layer('off', { visible: false }), layer('lock', { locked: true })];
    const a = mk(hatch('X')); const hidden = mk(hatch('X'), {}, 'off'); const locked = mk(hatch('X'), {}, 'lock');
    assert.deepEqual(ids(selectablePool([a, hidden, locked], layers)), [a.id]);
  });
});
