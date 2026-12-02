/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The storey name beside a level mark (#979): read from the model's storeys at print and never saved; a mark saved without `showName` prints
 * what it printed; one view switch decides for all its marks; marks too close in height stand side by side, so no text stands over another.
 */

import { describe, expect, it } from 'vitest';
import type { SheetViewport } from './document.js';
import { readShape } from './draft-read.js';
import type { DraftEntity, LevelMarkShape } from './draft-types.js';
import { levelLabel, storeyNameOf, withLevelName, type NamedLevel } from './level-names.js';
import { planLevels, type LevelsInput } from './levelall/plan.js';
import { viewportAnnotations, type SheetAnnotations } from './sheet-annotations.js';
import { tableWidthEm } from './text-advance.js';

const levels: NamedLevel[] = [{ name: 'Ground Floor', elevation: 0 }, { name: 'First Floor', elevation: 2.7 }];
const vp = { id: 'vp', viewId: 'v', x: 0, y: 0, scale: 100 } as unknown as SheetViewport;
const mark = (more: Partial<LevelMarkShape> = {}): LevelMarkShape => ({ type: 'level', p: { x: 0, y: 0 }, value: 2.7, height: 0.25, ...more });
const draft = (shape: LevelMarkShape): DraftEntity => ({ id: 'd', viewId: 'v', layerId: 'L', shape, params: {} });
const annotations = (shape: LevelMarkShape, more: Partial<SheetAnnotations> = {}): SheetAnnotations => ({ drafts: [draft(shape)], layers: [], groups: [], book: { textStyles: [], dimStyles: [] }, locale: 'en', ...more });
const print = (a: SheetAnnotations, view?: { levelNames?: boolean }) =>
  viewportAnnotations({ view: view as never, vp, at: (p) => ({ x: p.x * 10, y: p.y * 10 }), frame: { kx: 1, ky: 1 }, box: null }, a);

describe('which storey a mark stands at', () => {
  it('names the storey whose floor stands at the mark, within a centimetre, and none between storeys', () => {
    expect(storeyNameOf({ value: 2.7 }, levels)).toBe('First Floor');
    expect(storeyNameOf({ value: 2.705 }, levels)).toBe('First Floor');
    expect(storeyNameOf({ value: 1.2 }, levels)).toBeNull();
    expect(storeyNameOf({ value: 6.32 }, levels)).toBeNull();
  });

  it('reads the name from the storeys it is given: a renamed storey is renamed on the mark, nothing saved', () => {
    const shape = mark({ showName: true });
    expect(levelLabel('en', withLevelName(shape, undefined, levels))).toBe('+2.70 First Floor');
    expect(levelLabel('en', withLevelName(shape, undefined, [levels[0], { name: 'Wall plate', elevation: 2.7 }]))).toBe('+2.70 Wall plate');
    expect('storeyName' in shape).toBe(false);
  });

  it('a mark on a plan names the storey its reference names, by GlobalId or by name', () => {
    const guarded: NamedLevel[] = [{ name: 'Ground Floor', elevation: 0, storeyGlobalIds: ['g0'] }, { name: 'First Floor', elevation: 2.7, storeyGlobalIds: ['g1'] }];
    expect(storeyNameOf({ value: 0, ref: { at: { x: 0, y: 0 }, storey: 'g1' } }, guarded)).toBe('First Floor');
    expect(storeyNameOf({ value: 0, ref: { at: { x: 0, y: 0 }, storey: 'Ground Floor' } }, guarded)).toBe('Ground Floor');
  });

  it('a long name is cut to a fixed width, with an ellipsis', () => {
    const name = 'Mezzanine under the north roof above the courtyard';
    const label = levelLabel('en', { value: 2.7, storeyName: name });
    expect(label.startsWith('+2.70 Mezzanine under the nor')).toBe(true);
    expect(label.endsWith('…')).toBe(true);
    expect([...label].length).toBeLessThanOrEqual('+2.70 '.length + 24);
  });
});

describe('a level mark on the paper (#979)', () => {
  it('a mark saved before names existed prints its figure alone, whatever storeys the sheet knows', () => {
    const old = mark();
    const without = print(annotations(old));
    expect(print(annotations(old, { levels }))).toEqual(without);
    expect(without.texts.map((t) => t.text)).toEqual(['+2.70']);
  });

  it('a mark that asks for its name prints it after the figure, one text, as the DXF takes it', () => {
    const { texts } = print(annotations(mark({ showName: true }), { levels }));
    expect(texts.map((t) => t.text)).toEqual(['+2.70 First Floor']);
  });

  it('the view switch decides over the mark: on names an old mark, off hides a new one', () => {
    expect(print(annotations(mark()), { levelNames: true }).texts).toHaveLength(1);
    expect(print(annotations(mark(), { levels }), { levelNames: true }).texts.map((t) => t.text)).toEqual(['+2.70 First Floor']);
    expect(print(annotations(mark({ showName: true }), { levels }), { levelNames: false }).texts.map((t) => t.text)).toEqual(['+2.70']);
  });

  it('a mark at no storey (the top of the building) prints the figure alone, switched on or not', () => {
    expect(print(annotations(mark({ value: 6.32, showName: true }), { levels })).texts.map((t) => t.text)).toEqual(['+6.32']);
  });

  it('showName is saved and read back; the derived name is never read', () => {
    const read = readShape({ type: 'level', p: { x: 1, y: 2 }, value: 2.7, height: 0.25, showName: true, storeyName: 'Typed by hand' }, 'x');
    expect(read).toMatchObject({ type: 'level', showName: true });
    expect('storeyName' in read).toBe(false);
    expect('showName' in readShape({ type: 'level', p: { x: 1, y: 2 }, value: 2.7, height: 0.25 }, 'x')).toBe(false);
  });
});

describe('LEVELALL places marks whose names do not collide (#979)', () => {
  const h = 0.25;
  const input = (storeys: NamedLevel[], more: Partial<LevelsInput> = {}): LevelsInput => ({
    levels: storeys, bounds: { x0: 0, y0: 0, x1: 10, y1: 8 }, existing: [], taken: [], textHeight: h, paperUnit: 0.1, ...more,
  });
  /** The box a mark takes: the symbol and the figure and name over its line, toward paper right (a mirrored view runs the other way). */
  const box = (m: LevelMarkShape, name: string | null, sign: 1 | -1) => {
    const reach = Math.max(5, 1.3 + tableWidthEm(levelLabel('en', { value: m.value, ...(name ? { storeyName: name } : {}) }))) * h;
    const [a, b] = [m.p.x - sign * h, m.p.x + sign * reach];
    return { x0: Math.min(a, b), x1: Math.max(a, b), y0: m.p.y, y1: m.p.y + 1.4 * h };
  };
  const overlaps = (a: ReturnType<typeof box>, b: ReturnType<typeof box>) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 1e-9 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 1e-9;

  it.each([1, -1] as const)('two storeys 15 cm apart (screen right %i): no box over another, every mark at its own height with its own name', (sign) => {
    const close: NamedLevel[] = [{ name: 'Ground Floor', elevation: 0 }, { name: 'Gallery', elevation: 0.15 }, { name: 'First Floor', elevation: 2.7 }];
    const plan = planLevels(input(close, { screenRight: sign }));
    expect(plan.marks.map((m) => m.shape.value)).toEqual([0, 0.15, 2.7, 8]);
    expect(plan.marks.every((m) => m.shape.showName === true)).toBe(true);
    const boxes = plan.marks.map((m) => box(m.shape, storeyNameOf(m.shape, close), sign));
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) expect(overlaps(boxes[i], boxes[j]), `marks ${i} and ${j}`).toBe(false);
    // The two close marks stand in different columns; the lower one is the outer, so its thin line never crosses the other's text.
    const [low, high] = plan.marks;
    expect(low.shape.p.x).not.toBe(high.shape.p.x);
    // The building's right edge is x = 10 and the marks stand to its right: the lower one is farther out.
    expect(low.shape.p.x).toBeGreaterThan(high.shape.p.x);
  });

  it('marks far enough apart share one line, as they always did', () => {
    const plan = planLevels(input([{ name: 'Ground Floor', elevation: 0 }, { name: 'First Floor', elevation: 2.7 }]));
    expect(new Set(plan.marks.map((m) => m.shape.p.x)).size).toBe(1);
  });

  it('the line stands clear of the building by the longest name', () => {
    // Something stands right of the building, so the marks go left, where the label runs toward the building: a longer name puts the mark farther out.
    const left = { taken: [{ x0: 10.5, y0: 0, x1: 12, y1: 8 }] };
    const plain = planLevels(input([{ name: 'A', elevation: 0 }], left));
    const long = planLevels(input([{ name: 'A very long storey name indeed', elevation: 0 }], left));
    expect(plain.side).toBe('left');
    expect(long.marks[0].shape.p.x).toBeLessThan(plain.marks[0].shape.p.x);
  });
});
