/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** LEVELALL's planner: a mark at each level the view shows and at the top, on one line, on the freer side. */

import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import { planLevels, type LevelShape, type LevelsInput } from './plan.js';

const base: LevelsInput = {
  levels: [{ name: 'EG', elevation: 0 }, { name: 'DG', elevation: 3.1 }, { name: 'OG', elevation: 12 }, { name: 'UG', elevation: -3 }],
  bounds: { x0: 0, y0: -0.3, x1: 12, y1: 7.4 },
  existing: [],
  taken: [],
  textHeight: 0.25,
  paperUnit: 0.1,
};
const ys = (marks: { shape: LevelShape }[]) => marks.map((m) => m.shape.value);

describe('planLevels', () => {
  it('marks each storey level the view shows, and the top of the building', () => {
    const plan = planLevels(base);
    // 12 m and -3 m are outside the building shown; the top is its own mark.
    assert.deepEqual(ys(plan.marks), [0, 3.1, 7.4]);
  });
  it('puts them on one vertical line outside the building, each at its own height, referencing the building edge', () => {
    const { marks, side } = planLevels(base);
    assert.equal(side, 'right');
    assert.equal(new Set(marks.map((m) => m.shape.p.x)).size, 1);
    assert.ok(marks[0].shape.p.x > base.bounds.x1 + 1.2);
    marks.forEach((m) => {
      assert.equal(m.shape.p.y, m.shape.value);
      assert.deepEqual(m.shape.ref, { at: { x: base.bounds.x1, y: m.shape.value } });
    });
  });
  it('takes the side with more room', () => {
    const note = { x0: 13, y0: 1, x1: 15, y1: 2 };
    assert.equal(planLevels({ ...base, taken: [note] }).side, 'left');
    const left = planLevels({ ...base, taken: [note] }).marks[0].shape;
    assert.ok(left.p.x + 5 * 0.25 < base.bounds.x0, 'the symbol, which reaches right, ends clear of the building');
    // Room is the free width beside the building: the nearer neighbour on each side decides.
    assert.equal(planLevels({ ...base, taken: [{ x0: -3, y0: 1, x1: -1, y1: 2 }, note] }).side, 'right');
  });
  it('stands clear of the dimension strings beside a section, on the side where it is nearest the building', () => {
    // Three strings on the left from 0.8 m out, as DIMALL draws them, and a tag on the right that ends short of the marks: the left has "more room" but no place for them.
    const strings = [0.8, 1.6, 2.4].map((out) => ({ x0: -out - 0.4, y0: -0.3, x1: -out + 0.1, y1: 7.4 }));
    const tag = { x0: 12.2, y0: 1, x1: 13.1, y1: 1.6 };
    const beside = planLevels({ ...base, taken: [...strings, tag] });
    assert.equal(beside.side, 'right');
    assert.deepEqual(beside.marks, planLevels({ ...base, taken: strings }).marks);
    // Strings on both sides: the marks go outside the nearer ones, and nothing of a mark is on a string.
    const both = planLevels({ ...base, taken: [...strings, ...strings.slice(0, 2).map((r) => ({ ...r, x0: 12 - r.x1, x1: 12 - r.x0 }))] });
    assert.equal(both.side, 'right');
    for (const { shape } of both.marks) assert.ok(shape.p.x - 0.25 > 12 + 2, `a mark at ${shape.p.x} on the strings`);
    // On the left the name of the storey runs toward the building: its end is clear of the strings too.
    const left = planLevels({ ...base, taken: [...strings, { x0: 12.1, y0: -0.3, x1: 18, y1: 7.4 }] });
    assert.equal(left.side, 'left');
    for (const { shape } of left.marks) assert.ok(shape.p.x + 5 * 0.25 < -2.8, `the name of a mark at ${shape.p.x} on the strings`);
  });
  it('adds only what is missing the second time', () => {
    const first = planLevels(base);
    const again = planLevels({ ...base, existing: first.marks.map((m) => m.shape) });
    assert.equal(again.marks.length, 0);
    assert.equal(again.already, 3);
    const partly = planLevels({ ...base, existing: [first.marks[1].shape] });
    assert.deepEqual(ys(partly.marks), [0, 7.4]);
  });
  it('does not mark the top twice when a storey is at the top', () => {
    const plan = planLevels({ ...base, levels: [...base.levels, { name: 'Roof', elevation: 7.4 }] });
    assert.deepEqual(ys(plan.marks), [0, 3.1, 7.4]);
  });
  it('puts a level where the view reads its height, when the drawing y is not the height (#675)', () => {
    // A section whose plane origin is 1.5 m up: drawing y 0 is height 1.5.
    const plan = planLevels({ ...base, bounds: { x0: 0, y0: -1.8, x1: 12, y1: 5.9 }, heightAt: (p) => p.y + 1.5 });
    assert.deepEqual(plan.marks.map((m) => [Math.round(m.shape.p.y * 1e6) / 1e6, Math.round(m.shape.value * 1e6) / 1e6]), [[-1.5, 0], [1.6, 3.1], [5.9, 7.4]]);
    plan.marks.forEach((m) => assert.equal(m.shape.ref?.at.y, m.shape.p.y));
  });
  it('never runs a line through the figure of a mark below it, however close the levels stand', () => {
    const h = base.textHeight;
    for (const step of [0.2, 0.3, 0.4, 0.5, 0.55, 0.7]) for (const left of [false, true]) {
      const levels = Array.from({ length: 6 }, (_, i) => ({ name: `L${i}`, elevation: 2 + i * step }));
      const { marks } = planLevels({ ...base, levels, taken: left ? [{ x0: 12.1, y0: -0.3, x1: 30, y1: 7.4 }] : [] });
      assert.equal(marks.length, 7);
      for (const over of marks) for (const under of marks) {
        if (over === under) continue;
        // What a mark prints (`drawLevel`): its line five heights long, the thin line from the building to it, its figure from 1.15 to 2.15 heights over the line.
        const [a, b] = [over.shape, under.shape];
        const lineTo = [Math.min(a.p.x - h, a.ref!.at.x), Math.max(a.p.x + 5 * h, a.ref!.at.x)];
        const figure = [b.p.x + 1.3 * h, b.p.x + 5 * h];
        const crosses = a.p.y > b.p.y + 1.15 * h && a.p.y < b.p.y + 2.15 * h && lineTo[0] < figure[1] && lineTo[1] > figure[0];
        assert.ok(!crosses, `the line of ${a.value} through the figure of ${b.value}, ${step} m apart, on the ${left ? 'left' : 'right'}`);
      }
    }
  });
  it('is the same every time', () => assert.deepEqual(planLevels(base), planLevels(base)));
});
