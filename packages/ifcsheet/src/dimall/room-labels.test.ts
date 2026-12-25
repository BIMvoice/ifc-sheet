/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** A room's name steps aside for the room's dimensions, and only then. The room is 2.1 m wide and 4.6 m deep, the kitchen of bloc-p4. */

import { describe, expect, it } from 'vitest';
import type { DraftEntity, Pt } from '../draft-types.js';
import { annotationRects } from './annotation-rects.js';
import { rect } from './fixture.js';
import { tableMeasure } from './measure.js';
import { roomLabelMoves } from './room-labels.js';

const H = 0.25;
const ring: Pt[] = rect(0, 0, 2.1, 4.6);
const name = (text: string, x: number, y: number, extra: Partial<DraftEntity['params']> = {}, leader?: Pt): DraftEntity => ({
  id: 'name', viewId: 'v', layerId: '0', shape: { type: 'text', p: { x, y }, text, height: H, rotation: 0, ...(leader ? { leader } : {}) }, params: { atype: 'tagall-room', labelOf: 'room', ...extra },
}) as DraftEntity;
const rectsOf = annotationRects(tableMeasure);
/** The room's depth needs a strip of `width` clear from end to end beside the name. */
const missing = (width: number) => (drafts: readonly DraftEntity[]) => {
  const r = rectsOf(drafts)[0];
  return !r || r.x0 >= width || 2.1 - r.x1 >= width ? 0 : 1;
};
const run = (label: DraftEntity, width: number, more: Partial<Parameters<typeof roomLabelMoves>[0]> = {}) =>
  roomLabelMoves({ rooms: [{ guid: 'room', ring }], drafts: [label], rectsOf, blocked: [], lines: [], acrossLines: [], height: H, missingIn: () => missing(width), ...more });
const text = (m: ReturnType<typeof run>) => m.get('name') as Extract<DraftEntity['shape'], { type: 'text' }> | undefined;

describe('the name of a narrow room', () => {
  const centred = name('Bucatarie ap.2\n9.86 m²', 0.25, 2.3);

  it('steps sideways by no more than its dimension needs', () => {
    const moved = text(run(centred, 0.4))!;
    expect(moved.text).toBe('Bucatarie ap.2\n9.86 m²');
    expect(moved.p.y).toBe(2.3);
    expect(Math.abs(moved.p.x - 0.25)).toBeLessThan(0.25);
    expect(missing(0.4)([{ ...centred, shape: moved }])).toBe(0);
  });

  it('breaks in two lines when it is too wide to step aside', () => {
    expect(text(run(centred, 0.8))!.text).toBe('Bucatarie\nap.2\n9.86 m²');
  });

  it('stays when that gains nothing, when it was not placed by the set, and when it is out on a leader', () => {
    expect(run(centred, 3, { missingIn: () => () => 1 }).size).toBe(0);
    expect(run(name('Bucatarie ap.2', 0.25, 2.3, { atype: 'my-note' }), 0.4).size).toBe(0);
    expect(run(name('Bucatarie ap.2', 0.25, 2.3, {}, { x: 1, y: 4 }), 0.4).size).toBe(0);
  });

  it('does not step onto a line of the drawing, another mark, or out of its room', () => {
    const left = text(run(centred, 0.4, { lines: [{ a: { x: 0.1, y: 0 }, b: { x: 0.1, y: 4.6 } }] }))!;
    expect(rectsOf([{ ...centred, shape: left }])[0].x0).toBeGreaterThan(0.1);
    expect(run(centred, 0.4, { blocked: [{ x0: 0, y0: 0, x1: 2.1, y1: 4.6 }] }).size).toBe(0);
  });

  it('prefers a place clear of a section line across the room', () => {
    const moved = text(run(centred, 0.4, { acrossLines: [{ a: { x: 0, y: 2.1 }, b: { x: 2.1, y: 2.1 } }] }))!;
    const r = rectsOf([{ ...centred, shape: moved }])[0];
    expect(r.y0 >= 2.1 || r.y1 <= 2.1).toBe(true);
  });
});
