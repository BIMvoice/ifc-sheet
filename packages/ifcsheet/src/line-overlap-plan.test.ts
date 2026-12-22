/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The line merge worked out from packed numbers (`overlapPlan`, the pens worker's change): a plan made from arrays that were
 * handed over as a worker's are, and handed back, gives the very lines the merge on the page gives, and a merge kept ahead
 * (`mergeAhead`) is the one the pens, the lines drawn once and the cover lines are then made from, with no second merge.
 */

import { describe, expect, it } from 'vitest';
import { coverLinesOf, hasMergedLines, linesDrawnOnce, mergeAhead, penGroups } from './drawing-pens.js';
import { packedLines, withPlan, withoutOverlaps, type StyledLine } from './line-overlap.js';
import { buffersOf, overlapPlan, type OverlapPlan, type PackedLines } from './line-overlap-plan.js';
import { hiddenLineEntry } from './element-graphics.js';
import { viewStyler, type StyleItem, type ViewStyler } from './view-style.js';

type P = { x: number; y: number };
const item = (entityId: number, category: string, start: P, end: P): StyleItem => ({ entityId, ifcType: 'IfcWall', category, ...(category === 'hidden' ? { visibility: 'hidden' } : {}), line: { start, end } });

/** As a worker gets a message and answers it: the arrays handed over (the sender's are left empty), not copied. */
function throughWorker(packed: PackedLines): OverlapPlan {
  const received = structuredClone(packed, { transfer: buffersOf(packed) });
  const plan = overlapPlan(received);
  return structuredClone(plan, { transfer: buffersOf(plan) });
}

/** A fixed sequence, the same every run. */
function sequence(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
}

/** Lines that lie on each other in every way the merge knows: copies, parts, reversed, a hair off, in single precision, and lines of no length. */
function drawing(count: number, seed: number): StyleItem[] {
  const next = sequence(seed);
  const kinds = ['cut', 'projection', 'hidden'];
  const lines: StyleItem[] = [];
  while (lines.length < count) {
    const a = { x: -6 + Math.floor(next() * 48) * 0.25, y: -2 + Math.floor(next() * 60) * 0.1 };
    const slope = [0, 0, 0.35, -1.9][Math.floor(next() * 4)], run = 0.5 + next() * 9;
    const b = next() < 0.3 ? { x: a.x, y: a.y + run } : { x: a.x + run, y: a.y + run * slope };
    const at = (t: number): P => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    lines.push(item(1 + lines.length % 37, kinds[Math.floor(next() * 3)], a, b));
    for (let k = Math.floor(next() * 4); k > 0; k--) {
      const t0 = next() * 0.7, t1 = t0 + 0.05 + next() * 0.25;
      const p = at(t0), q = at(t1), off = next() < 0.2 ? 7.5e-9 : 0;
      const ends: [P, P] = next() < 0.3 ? [{ x: Math.fround(q.x), y: Math.fround(q.y) }, { x: Math.fround(p.x), y: Math.fround(p.y) }] : [{ x: p.x, y: p.y + off }, { x: q.x, y: q.y + off }];
      lines.push(item(1 + lines.length % 37, kinds[Math.floor(next() * 3)], ends[0], ends[1]));
    }
    if (next() < 0.05) lines.push(item(900, 'projection', a, a));
  }
  return lines;
}

const styled = (lines: readonly StyleItem[], styler: ViewStyler): StyledLine<StyleItem>[] => lines.map((l) => ({ item: l, style: styler.line(l) }));

describe('the line merge from packed numbers (pens worker)', () => {
  const styler = viewStyler({ graphics: undefined });

  it('gives the same lines, to the last bit, when its arrays are handed to a worker and the plan handed back', () => {
    const lines = styled(drawing(6000, 7), styler);
    const direct = withoutOverlaps(lines);
    const viaWorker = withPlan(lines, throughWorker(packedLines(lines)));
    // Something was merged, or the comparison says nothing.
    expect(direct.length).not.toBe(lines.length);
    expect(direct.some((l, i) => l !== lines[i])).toBe(true);
    // `toEqual` holds 0 and -0 apart and compares every double exactly.
    expect(viaWorker).toEqual(direct);
    expect(viaWorker.map((l) => l.item === direct[viaWorker.indexOf(l)].item)).toContain(true);
  });

  it('names only the lines that gave something up: a line kept whole is the line given, by identity', () => {
    const lines = styled([
      item(1, 'cut', { x: 0, y: 0 }, { x: 10, y: 0 }),
      item(2, 'projection', { x: 2, y: 0 }, { x: 6, y: 0 }), // wholly on the cut line: goes
      item(3, 'projection', { x: 8, y: 0 }, { x: 12, y: 0 }), // sticks out by 2 m
      item(4, 'hidden', { x: 0, y: 5 }, { x: 4, y: 5 }),
    ], styler);
    const plan = throughWorker(packedLines(lines));
    expect([...plan.changed].sort()).toEqual([1, 2]);
    const out = withPlan(lines, plan);
    expect(out.map((l) => l.item.entityId)).toEqual([1, 3, 4]);
    expect(out[0]).toBe(lines[0]);
    expect(out[2]).toBe(lines[3]);
    expect(out[1].item.line).toEqual({ start: { x: 10, y: 0 }, end: { x: 12, y: 0 } });
    expect(out[1].style).toBe(lines[2].style);
  });

  it('ranks a line restyled on its own first and the heavier pen first, as the styles say', () => {
    const WALL = '2O2Fr$t4X7Zf8NOew3FLOH';
    const seen = item(1, 'projection', { x: 0, y: 0 }, { x: 4, y: 0 });
    const own = viewStyler({ graphics: { lineStyles: { [hiddenLineEntry(WALL, seen.line!)]: { color: '#ff0000' } } }, globalIdOf: (id) => (id === 1 ? WALL : 'other') });
    const lines = styled([seen, item(2, 'cut', { x: 0, y: 0 }, { x: 4, y: 0 })], own);
    // The restyled seen line stays and the cut line under it goes: the reverse of the rank by kind.
    expect(withPlan(lines, throughWorker(packedLines(lines))).map((l) => l.item.entityId)).toEqual([1]);
  });

  it('refuses a plan made for another list of lines', () => {
    const lines = styled(drawing(50, 3), styler);
    const plan = overlapPlan(packedLines(lines));
    expect(() => withPlan(lines.slice(1), plan)).toThrow(/merge plan/);
  });

  it('keeps a merge worked out ahead: the pens, the lines drawn once and the cover lines come from it, with no second merge', () => {
    const base = viewStyler({ graphics: undefined });
    let asked = 0;
    const counted: ViewStyler = { ...base, line: (l) => { asked++; return base.line(l); } };
    const lines = drawing(3000, 19);
    const expected = withoutOverlaps(styled(lines, base));
    expect(hasMergedLines(lines, counted)).toBe(false);
    const ahead = mergeAhead(lines, counted);
    expect(hasMergedLines(lines, counted)).toBe(false);
    ahead.prime(throughWorker(ahead.pack()));
    expect(hasMergedLines(lines, counted)).toBe(true);
    expect(hasMergedLines(lines, base)).toBe(false);
    expect(linesDrawnOnce(lines, counted)).toEqual(expected.map((l) => l.item));
    expect(penGroups([], lines, counted).flatMap((g) => g.lines)).toHaveLength(expected.filter((l) => l.style.visible).length);
    expect(coverLinesOf(lines, counted)).toEqual(coverLinesOf([...lines], base));
    // Each line was styled once, by `mergeAhead`: nothing merged these lines again.
    expect(asked).toBe(lines.length);
  });
});
