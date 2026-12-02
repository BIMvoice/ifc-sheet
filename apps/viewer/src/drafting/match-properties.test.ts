/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** MATCHPROP's rule (#982), per kind of entity: what a target takes of a source, and what it never does. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MATCH_PARTS, matchEntity, matchTargets, resetMatchParts, toggleMatchPart, matchParts, type MatchPart } from './match-properties';
import type { DraftEntity, DraftLayer, DraftParamValue, EntityShape } from './types';

const P = { x: 0, y: 0 };
let n = 0;
const mk = (shape: EntityShape, params: Record<string, DraftParamValue> = {}, layerId = '0'): DraftEntity => ({ id: `e${++n}`, viewId: 'v', layerId, shape, params });
const LAYERS: DraftLayer[] = [
  { id: '0', name: '0', color: '#111111', visible: true, locked: false },
  { id: 'A', name: 'A', color: '#aa0000', visible: true, locked: false, lineWeight: 0.5, lineType: 'dashed' },
];
const env = { layers: LAYERS };
const ALL = new Set<MatchPart>(MATCH_PARTS);
const only = (...p: MatchPart[]) => new Set<MatchPart>(p);
const hatch = (extra: object = {}): EntityShape => ({ type: 'hatch', loops: [[P, { x: 1, y: 0 }, { x: 1, y: 1 }]], pattern: 'ANSI31', scale: 1, angle: 0, ...extra });
const text = (t: string, extra: object = {}): EntityShape => ({ type: 'text', p: P, text: t, height: 0.25, rotation: 0, ...extra });
const line = (): EntityShape => ({ type: 'line', a: P, b: { x: 3, y: 0 } });

describe('match properties, per kind', () => {
  it('a hatch takes pattern, scale, angle, colour and opacity, and keeps its own loops', () => {
    const src = mk(hatch({ pattern: 'BRICK', scale: 2, angle: 0.5, color: '#00ff00', opaque: true, fill: '#eeeeee' }));
    const target = mk(hatch({ loops: [[P, { x: 5, y: 5 }, { x: 5, y: 0 }]] }));
    const out = matchEntity(src, target, ALL, env);
    assert.deepEqual(out.shape, { type: 'hatch', loops: (target.shape as { loops: unknown }).loops, pattern: 'BRICK', scale: 2, angle: 0.5, color: '#00ff00', opaque: true, fill: '#eeeeee' });
  });

  it('a hatch whose source has no colour or fill loses its own, as the source has none', () => {
    const out = matchEntity(mk(hatch()), mk(hatch({ color: '#ff0000', opaque: true, fill: '#fff' })), ALL, env);
    assert.equal('color' in out.shape, false);
    assert.equal('opaque' in out.shape, false);
  });

  it('a text takes its text style, overrides and height, and keeps its words and its place', () => {
    const src = mk(text('Source', { height: 0.5 }), { textStyle: 'title', 'o.bold': true, 'o.color': '#123456' });
    const target = mk(text('Target', { height: 0.25, p: { x: 7, y: 8 } }), { textStyle: 'standard', 'o.italic': true });
    const out = matchEntity(src, target, ALL, env);
    assert.deepEqual(out.params, { textStyle: 'title', 'o.bold': true, 'o.color': '#123456' });
    assert.deepEqual(out.shape, { type: 'text', p: { x: 7, y: 8 }, text: 'Target', height: 0.5, rotation: 0 });
  });

  it('a dimension takes its dimension style, overrides and height, and keeps what it measures', () => {
    const dim = (params: Record<string, DraftParamValue>, a: number): DraftEntity => mk({ type: 'dimension', variant: 'aligned', a: { x: a, y: 0 }, b: { x: a + 2, y: 0 }, at: { x: a, y: 1 }, height: 0.25 }, params);
    const src = dim({ dimStyle: 'fine', 'o.arrow': 'dot' }, 0);
    const target = dim({ dimStyle: 'standard', 'o.precision': 2 }, 10);
    const out = matchEntity(src, target, ALL, env);
    assert.deepEqual(out.params, { dimStyle: 'fine', 'o.arrow': 'dot' });
    assert.deepEqual((out.shape as { a: unknown; b: unknown }).a, { x: 10, y: 0 });
  });

  it('a drafted line takes the pen overrides and the layer, and keeps its ends', () => {
    const src = mk(line(), { 'o.color': '#ff0000', 'o.lineWeight': 0.7, 'o.lineType': 'dotted' }, 'A');
    const target = mk({ type: 'line', a: { x: 1, y: 1 }, b: { x: 9, y: 9 } });
    const out = matchEntity(src, target, ALL, env);
    assert.equal(out.layerId, 'A');
    assert.deepEqual(out.params, { 'o.color': '#ff0000', 'o.lineWeight': 0.7, 'o.lineType': 'dotted' });
    assert.deepEqual(out.shape, target.shape);
  });

  it('without the layer part, the pen of the source as drawn (its layer\'s, too) becomes the target\'s own', () => {
    const src = mk(line(), {}, 'A');
    const target = mk(line(), {}, '0');
    const out = matchEntity(src, target, only('pen'), env);
    assert.equal(out.layerId, '0');
    assert.deepEqual(out.params, { 'o.color': '#aa0000', 'o.lineWeight': 0.5, 'o.lineType': 'dashed' });
  });

  it('a leader takes the end and a text takes the frame of the source', () => {
    const src = mk({ type: 'leader', pts: [P, { x: 1, y: 1 }], text: 'a', height: 0.25, leaderEnd: 'dot' });
    const leader = mk({ type: 'leader', pts: [P, { x: 5, y: 5 }], text: 'b', height: 0.25 });
    assert.equal((matchEntity(src, leader, ALL, env).shape as { leaderEnd?: string }).leaderEnd, 'dot');
    const framed = mk(text('f', { frame: 'circle' }));
    const plain = mk(text('p'));
    assert.equal((matchEntity(framed, plain, only('frame'), env).shape as { frame?: string }).frame, 'circle');
    assert.equal((matchEntity(plain, framed, only('frame'), env).shape as { frame?: string }).frame, undefined, 'the source has no frame: the target loses its');
  });
});

describe('match properties never changes what it must not', () => {
  it('a tag keeps what it refers to, its type and its words', () => {
    const tag = (guid: string, atype: string, words: string, extra: Record<string, DraftParamValue> = {}) => mk({ type: 'leader', pts: [P, { x: 1, y: 1 }], text: words, height: 0.25 }, { tagOf: guid, tagField: 'NAME', atype, ...extra });
    const src = tag('G1', 'door', 'D1', { textStyle: 'title' });
    const target = tag('G2', 'window', 'W7');
    const out = matchEntity(src, target, ALL, env);
    assert.equal(out.params.tagOf, 'G2');
    assert.equal(out.params.atype, 'window');
    assert.equal((out.shape as { text: string }).text, 'W7');
    assert.equal(out.params.textStyle, 'title', 'the look is taken');
  });

  it('a part a kind does not have leaves the target alone: the same object comes back', () => {
    const t = mk(text('x'));
    assert.equal(matchEntity(mk(hatch({ pattern: 'BRICK' })), t, ALL, env), t);
    const h = mk(hatch());
    assert.equal(matchEntity(mk(text('y')), h, ALL, env), h);
  });

  it('an object matched with itself, or with a look it already has, is not changed', () => {
    const a = mk(hatch());
    assert.equal(matchEntity(a, a, ALL, env), a);
    const b = mk(hatch());
    assert.equal(matchEntity(a, b, ALL, env), b);
  });

  it('a part left out is not copied', () => {
    const src = mk(hatch({ pattern: 'BRICK' }), {}, 'A');
    const target = mk(hatch());
    const out = matchEntity(src, target, only('layer'), env);
    assert.equal(out.layerId, 'A');
    assert.equal((out.shape as { pattern: string }).pattern, 'ANSI31');
  });
});

describe('matching several targets, and the choice that lasts', () => {
  it('lists only the targets that change, by id', () => {
    const src = mk(hatch({ pattern: 'BRICK' }));
    const a = mk(hatch()); const b = mk(hatch({ pattern: 'BRICK' })); const c = mk(text('t'));
    const changed = matchTargets(src, [a, b, c, src], ALL, env);
    assert.deepEqual([...changed.keys()], [a.id]);
  });

  it('toggling a part lasts until it is toggled again', () => {
    resetMatchParts();
    assert.equal(matchParts().has('hatch'), true);
    assert.equal(toggleMatchPart('hatch'), false);
    assert.equal(matchParts().has('hatch'), false);
    assert.equal(toggleMatchPart('hatch'), true);
    resetMatchParts();
  });
});
