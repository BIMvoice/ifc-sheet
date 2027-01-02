/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** DIMALL's dimensions after the model changed: the ones that are out of date are measured again, and nothing else moves. */

import { describe, expect, it } from 'vitest';
import { styleBookOf } from '../style-fit.js';
import type { DraftEntity } from '../draft-types.js';
import { annotationRects } from './annotation-rects.js';
import { planDimAll, type DimAllInputs } from './dimall.js';
import { house, part, rect } from './fixture.js';
import { tableMeasure } from './measure.js';
import { renewDimAll } from './renew.js';
import type { PlanPart } from './types.js';

let id = 0;
const ROOM = { guid: 'room-1', ring: rect(0.3, 0.3, 7.4, 5) };
function inputs(parts: readonly PlanPart[], placed: readonly DraftEntity[]): DimAllInputs {
  return {
    viewId: 'v', layerId: '0', placed, parts, rooms: [ROOM], obstacles: [], newId: () => `d${++id}`, book: styleBookOf(undefined, undefined), paperUnit: 0.1,
    settings: { textHeight: 0.25, textStyle: 'standard', dimStyle: 'standard' }, reader: { sectionLink: () => null, measure: tableMeasure }, rectsOf: annotationRects(tableMeasure),
  };
}
const first = (): DraftEntity[] => planDimAll(inputs(house(), [])).add;
/** The house with its cross wall at the south facade 0.5 m further east: x 7.9..8.14 instead of 7.4..7.64. */
const changed = (): PlanPart[] => house().map((p) => (p.rings[0][0].x === 7.4 ? part('wall', rect(7.9, 0.3, 8.14, 6)) : p));
const length = (d: DraftEntity): string => (d.shape.type === 'dimension' ? Math.hypot(d.shape.b.x - d.shape.a.x, d.shape.b.y - d.shape.a.y).toFixed(2) : '');
const after = (placed: readonly DraftEntity[], parts: readonly PlanPart[]): DraftEntity[] => {
  const { remove, add } = renewDimAll(inputs(parts, placed));
  return [...placed.filter((d) => !remove.includes(d.id)), ...add];
};
const spans = (drafts: readonly DraftEntity[]): string[] => drafts.flatMap((d) => (d.shape.type === 'dimension' ? [[d.shape.a, d.shape.b].map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).sort().join(' ')] : [])).sort();

describe('renewDimAll', () => {
  it('changes nothing on the model the dimensions were placed on', () => {
    const placed = first();
    expect(placed.length).toBeGreaterThan(8);
    expect(renewDimAll(inputs(house(), placed))).toEqual({ remove: [], add: [] });
  });

  it('measures again what a moved wall changed, so the view reads as one dimensioned afresh', () => {
    const placed = first();
    const { remove, add } = renewDimAll(inputs(changed(), placed));
    expect(remove.length).toBeGreaterThan(0);
    expect(remove.length, 'the strings of the other facades are left alone').toBeLessThan(placed.length / 2);
    expect(add.length).toBeGreaterThan(0);
    expect(spans(after(placed, changed()))).toEqual(spans(planDimAll(inputs(changed(), [])).add));
  });

  it('is done once: a second run finds nothing out of date', () => {
    const now = after(first(), changed());
    expect(renewDimAll(inputs(changed(), now))).toEqual({ remove: [], add: [] });
  });

  it('puts the new spans on the line the string stands on, with its style and layer', () => {
    // The whole south inner string pulled 0.4 m further out by hand, on a layer and in a style of its own.
    const mine = (d: DraftEntity) => String(d.params.dimAll).startsWith('inner:0,-1@');
    const placed = first().map((d): DraftEntity => (mine(d) && d.shape.type === 'dimension' ? { ...d, layerId: 'L', params: { ...d.params, dimStyle: 'office' }, shape: { ...d.shape, at: { x: d.shape.at.x, y: d.shape.at.y - 0.4 } } } : d));
    const line = placed.find(mine)!.shape;
    const { add } = renewDimAll(inputs(changed(), placed));
    const south = add.filter(mine);
    expect(south.length).toBeGreaterThan(0);
    for (const d of south) {
      expect(d.shape.type === 'dimension' && line.type === 'dimension' && d.shape.at.y - line.at.y).toBeCloseTo(0, 6);
      expect([d.layerId, d.params.dimStyle]).toEqual(['L', 'office']);
    }
  });

  it('leaves a dimension typed over, moved to other points or drawn by hand as it is', () => {
    const at = (d: DraftEntity) => d.shape.type === 'dimension' && [d.shape.a.x, d.shape.b.x].some((x) => Math.abs(x - 7.4) < 0.01);
    const placed = first();
    const touched = placed.filter(at);
    expect(touched.length).toBeGreaterThan(1);
    const typed = placed.map((d): DraftEntity => (d === touched[0] && d.shape.type === 'dimension' ? { ...d, shape: { ...d.shape, text: 'see detail' } } : d));
    expect(renewDimAll(inputs(changed(), typed)).remove).not.toContain(touched[0].id);
    const byHand = placed.map((d): DraftEntity => { if (d !== touched[0]) return d; const { dimAll: _gone, ...params } = d.params; return { ...d, params }; });
    expect(renewDimAll(inputs(changed(), byHand)).remove).not.toContain(touched[0].id);
  });

  it('does not bring back a span that was deleted where nothing changed', () => {
    const placed = first();
    const north = placed.find((d) => String(d.params.dimAll).startsWith('inner:0,1@'))!;
    const cut = placed.filter((d) => d !== north);
    expect(spans(after(cut, changed()))).not.toContain(spans([north])[0]);
  });

  it('follows a facade that moved out, whole string and all', () => {
    // The east wall 1 m further out, the walls that run to it 1 m longer.
    const wider = house().map((p): PlanPart => ({ ...p, rings: p.rings.map((r) => r.map((q) => ({ x: q.x >= 11.7 ? q.x + 1 : q.x, y: q.y }))) }));
    const now = after(first(), wider);
    expect(now.map(length)).toContain('13.00');
    expect(now.map(length)).not.toContain('12.00');
    expect(spans(now)).toEqual(spans(planDimAll(inputs(wider, [])).add));
  });

  it('places a room figure again when a wall has come to stand on it, though it still reads right', () => {
    const placed = first();
    const room = placed.find((d) => String(d.params.dimAll).startsWith('room:room-1:x'))!;
    const y = room.shape.type === 'dimension' ? room.shape.at.y : NaN;
    // The south wall thickened until it stands on the line; the room's width is what it was.
    const thick = house().map((p) => (p.kind === 'wall' && p.rings[0][0].y === 0 ? { ...p, rings: p.rings.map((r) => r.map((q) => (q.y === 0.3 ? { ...q, y: y + 0.1 } : q))) } : p));
    const { remove, add } = renewDimAll(inputs(thick, placed));
    expect(remove).toContain(room.id);
    const now = add.find((d) => d.params.dimAll === room.params.dimAll)!;
    expect(length(now)).toBe(length(room));
    expect(now.shape.type === 'dimension' && now.shape.at.y).toBeGreaterThan(y + 0.1);
  });

  it('leaves a view that cuts no wall alone: there is nothing to measure against', () => {
    expect(renewDimAll(inputs([], first()))).toEqual({ remove: [], add: [] });
  });

  it('measures an attic again that was dimensioned to where its roof cuts the gables off', () => {
    const gable = (x: number, whole: boolean, n: number): PlanPart[] => [
      { id: 900 + n, kind: 'wall', rings: [rect(x, 1.21, x + 0.3, 4.5), rect(x, 5.5, x + 0.3, 8.79)], ...(whole ? { body: rect(x, 0, x + 0.3, 10) } : {}) },
      { id: 950 + n, kind: 'window', rings: [rect(x + 0.1, 4.5, x + 0.2, 5.5)] },
    ];
    const attic = (whole: boolean): DimAllInputs => ({ ...inputs([...gable(0, whole, 1), ...gable(11.7, whole, 2)], []), rooms: [] });
    const old = planDimAll(attic(false)).add;
    expect(old.map(length).sort()).toEqual(['1.00', '1.00', '3.29', '3.29', '3.29', '3.29', '7.58', '7.58']);
    const { remove, add } = renewDimAll({ ...attic(true), placed: old });
    const now = [...old.filter((d) => !remove.includes(d.id)), ...add];
    expect(now.map(length).sort()).toEqual(['1.00', '1.00', '10.00', '10.00', '4.50', '4.50', '4.50', '4.50']);
    expect(renewDimAll({ ...attic(true), placed: now })).toEqual({ remove: [], add: [] });
    // The command run again adds what an attic had none of, the sides under the eaves, and repeats nothing.
    expect(planDimAll({ ...attic(true), placed: now }).add.map(length)).toEqual(['12.00', '12.00']);
  });
});
