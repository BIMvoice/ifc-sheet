/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The window marks along one side of a plan: beside the middle of the whole window, and all on one side of their wall. */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ALL_CHOICES } from '../annotate/choices.js';
import { annotateSetHeadless } from '../annotate/headless.js';
import { generateDefaultSet } from '../default-set.js';
import type { Pt } from '../draft-types.js';
import { openModel } from '../headless.js';
import { textRectOf } from '../labels/label-attach.js';
import { layoutLabels, type LayoutElement, type LayoutItem } from '../labels/label-layout.js';
import { refToRing } from '../labels/label-leader.js';
import { ringBounds } from '../labels/label-geometry.js';
import { MARK_TYPE_ID } from './types.js';
import { windowSides } from './window-sides.js';

const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const UNIT = 0.1;

// Four windows in the south wall of a plan 20 by 10; what stands before the last leaves no space close outside it.
const windows = [2, 5, 8, 14].map((x, i): LayoutItem => ({ id: `w${i}`, ring: rect(x, 0, x + 2, 0.2), w: 0.6, h: 0.4 }));
const shell: LayoutElement = { id: 'north', ring: rect(0, 9.8, 20, 10) };
const elements = (...extra: LayoutElement[]): LayoutElement[] => [...windows.map((w) => ({ id: w.id, ring: w.ring })), shell, ...extra];
const sides = (all: LayoutElement[], together: boolean): string[] => {
  const scene = { elements: all, annotations: [], paperUnit: UNIT };
  const plan = windowSides(windows, () => true, all, UNIT);
  const spots = layoutLabels(together ? plan.settled(layoutLabels(plan.outside, scene)) : windows, scene);
  return windows.map((w) => (spots.get(w.id)!.centre.y < 0 ? 'out' : 'in'));
};
const before = (id: string, x0: number, x1: number, depth: number): LayoutElement => ({ id, ring: rect(x0, -depth, x1, -0.05) });

describe('the window marks of one side of the building', () => {
  it('stand outside, the one behind a shallow balcony too', () => {
    const all = elements(before('balcony', 13, 17, 0.6));
    expect(sides(all, false)).toEqual(['out', 'out', 'out', 'in']);
    expect(sides(all, true)).toEqual(['out', 'out', 'out', 'out']);
  });

  it('leave one inside that would stand far out', () => {
    expect(sides(elements(before('terrace', 13, 17, 3)), true)).toEqual(['out', 'out', 'out', 'in']);
  });

  it('stand all inside where more than one in four has no place outside', () => {
    const all = elements(before('a', 7.5, 11, 3), before('b', 13, 17, 3));
    expect(sides(all, false)).toEqual(['out', 'out', 'in', 'in']);
    expect(sides(all, true)).toEqual(['in', 'in', 'in', 'in']);
  });
});

const VIEWER = new URL('../../../../apps/viewer/', import.meta.url);
const MODELS = ['public/samples/bloc-p4.ifc', 'src/test/__fixtures__/AC20-FZK-Haus.ifc'].map((p) => fileURLToPath(new URL(p, VIEWER)));
const WASM = fileURLToPath(new URL('../../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));

for (const path of MODELS) {
  describe.skipIf(!existsSync(path) || !existsSync(WASM))(`the window marks on the plans of ${path.split('/').pop()}`, () => {
    it('stand beside the middle of their window, one side of the wall along each side of the building', async () => {
      const model = await openModel(new Uint8Array(readFileSync(path)));
      const set = generateDefaultSet(model, { now: 0 })!;
      const plans = set.document.views.filter((v) => v.kind === 'plan');
      const { all } = await annotateSetHeadless({ model, set, choices: ALL_CHOICES, viewIds: new Set(plans.map((v) => v.id)) });
      const off: string[] = [], places = new Map<string, Set<number>>();
      const middle = (r: { x0: number; y0: number; x1: number; y1: number }): Pt => ({ x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 });
      let seen = 0;
      for (const v of plans) {
        const marks = all.flatMap((d) => (d.viewId === v.id && d.shape.type === 'text' && d.params.atype === MARK_TYPE_ID && d.shape.text.startsWith('W')
          ? [{ text: d.shape.text, at: middle(textRectOf(d.shape, -1)), win: ringBounds(refToRing(d.params.labelRef)!) }] : []));
        if (marks.length === 0) continue;
        const plan = middle({ x0: Math.min(...marks.map((m) => m.win.x0)), y0: Math.min(...marks.map((m) => m.win.y0)), x1: Math.max(...marks.map((m) => m.win.x1)), y1: Math.max(...marks.map((m) => m.win.y1)) });
        for (const { text, at, win } of marks) {
          const m = middle(win), flat = win.x1 - win.x0 > win.y1 - win.y0;
          seen++;
          if (Math.abs(flat ? at.x - m.x : at.y - m.y) > 0.1) off.push(`${v.name}: ${text}`);
          const wall = `${v.name}: ${flat ? (m.y > plan.y ? 'south' : 'north') : m.x < plan.x ? 'west' : 'east'}`;
          places.set(wall, (places.get(wall) ?? new Set()).add(Math.sign(flat ? at.y - m.y : at.x - m.x)));
        }
      }
      expect(seen).toBeGreaterThan(9);
      // Where nothing runs across them. On FZK the section lines and the strings' extension lines do: those marks slide along the wall.
      if (path.includes('bloc')) expect(off).toEqual([]);
      expect([...places].filter(([, s]) => s.size > 1).map(([w]) => w)).toEqual([]);
    }, 120_000);
  });
}
