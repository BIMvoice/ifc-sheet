/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The safe fixes of the drawing check (#994) on synthetic sheets: which faults carry one, what applying it does to the drafts, that the
 * moved text lands clear of everything, and that a fix that makes a new fault is taken back.
 */

import { describe, expect, it } from 'vitest';
import { checkDrawings } from './drawing-check.js';
import { applySafeFixes, fixDrawings } from './drawing-fix.js';
import { patchProjectDrafts } from './cli-fix-drawings.js';
import type { DraftEntity } from './draft-types.js';
import type { SheetGraphic, SheetText } from './sheet-graphic.js';
import type { SheetRef } from './sheet-stroke.js';

const ring = (x0: number, y0: number, x1: number, y1: number) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }, { x: x0, y: y0 }];

/** A drawing metre is 10 mm on the paper, along x to the right and along y up the sheet, from (50, 100). */
const ORIGIN = { x: 50, y: 100 };
const PAPER = { ex: { x: 10, y: 0 }, ey: { x: 0, y: -10 } };
const onPaper = (p: { x: number; y: number }) => ({ x: ORIGIN.x + p.x * PAPER.ex.x, y: ORIGIN.y + p.y * PAPER.ey.y });

function sheet(texts: SheetText[]): SheetGraphic {
  return {
    sheetId: 's1', number: 'A-101', name: 'Plans', paper: { w: 420, h: 297 },
    frame: [ring(10, 10, 410, 287), ring(230, 237, 410, 287)],
    fills: [], cut: [], lines: [], pens: [], symbols: { strokes: [], solids: [] }, marks: [], texts, images: [], underlays: [],
    viewports: [{ viewId: 'v1', box: { x: 20, y: 20, w: 200, h: 200 } }],
  };
}

const ref = (entity: string, kind: string, extra: Partial<SheetRef> = {}): SheetRef => ({ viewId: 'v1', entity, kind, ...extra });
const text = (at: { x: number; y: number }, words: string, r: SheetRef): SheetText => ({ at, text: words, size: 2.5, align: 'left', ref: r });

const textDraft = (id: string, p: { x: number; y: number }, words: string): DraftEntity => ({ id, viewId: 'v1', layerId: '0', params: {}, shape: { type: 'text', p, text: words, height: 0.25, rotation: 0 } });

/** The sheet the drafts print: each text draft at its place on the paper. */
const drawn = (drafts: readonly DraftEntity[]): SheetGraphic => sheet(drafts.flatMap((d) => (d.shape.type === 'text' ? [text(onPaper(d.shape.p), d.shape.text, ref(d.id, 'text', { paper: PAPER }))] : [])));

describe('safe fixes of the drawing check', () => {
  const drafts = [textDraft('a', { x: 0, y: 0 }, 'Living room'), textDraft('b', { x: 0.2, y: -0.1 }, 'Kitchen')];

  it('a text over a text has a move to the nearest free place; the figure of a far dimension has its place back', () => {
    const [fault, ...rest] = checkDrawings([drawn(drafts)]);
    expect(rest).toEqual([]);
    expect(fault).toMatchObject({ kind: 'text-over-text', safeFix: true, fix: { do: 'move-text', entity: 'b' } });
    // Along the page (y down) b moves by whole steps of half a millimetre, and the drawing move is that over ten.
    const fix = fault.fix as Extract<NonNullable<typeof fault.fix>, { do: 'move-text' }>;
    expect(fix.by.x * 10).toBeCloseTo(fix.byMm.x, 2);
    expect(fix.by.y * -10).toBeCloseTo(fix.byMm.y, 2);
    const far = sheet([{ ...text({ x: 100, y: 100 }, '7.11', ref('d', 'dimension', { part: 'figure', leaderMm: 22.6 })) }]);
    expect(checkDrawings([far])[0]).toMatchObject({ kind: 'long-leader', safeFix: true, fix: { do: 'default-figure-place', entity: 'd' } });
    // With another text where the figure belongs, going back would print one over the other: listed, not fixable by itself.
    const away = ref('d', 'dimension', { part: 'figure', leaderMm: 22.6, home: { x: -22, y: 0 } });
    const taken = (at: { x: number; y: number }) => checkDrawings([sheet([text({ x: 100, y: 100 }, '7.11', away), text(at, '11.19 m²', ref('tag', 'text', { paper: PAPER }))])]);
    expect(taken({ x: 78, y: 101 })).toMatchObject([{ kind: 'long-leader', safeFix: false }]);
    expect(taken({ x: 78, y: 120 })).toMatchObject([{ kind: 'long-leader', safeFix: true }]);
  });

  it('applies the move to the draft, and the redrawn sheet is clean', () => {
    const faults = checkDrawings([drawn(drafts)]);
    const applied = applySafeFixes(drafts, faults);
    expect(applied.changes).toHaveLength(1);
    expect(applied.drafts[0]).toEqual(drafts[0]);
    expect(applied.drafts[1].shape).not.toEqual(drafts[1].shape);
    expect(checkDrawings([drawn(applied.drafts)])).toEqual([]);
  });

  it('fixDrawings proves it: the faults after are the ones before without the fixed one, and the drafts are not changed in place', async () => {
    const before = JSON.stringify(drafts);
    const result = await fixDrawings({ drafts, sheets: [drawn(drafts)], redraw: async (d) => [drawn(d)] });
    expect(result.changes).toHaveLength(1);
    expect(result.after).toEqual([]);
    expect(JSON.stringify(drafts)).toBe(before);
  });

  it('takes a fix back when the redrawn sheet holds a fault the first did not', async () => {
    // A redraw that puts the moved text over the title block: the fix made a new fault, so it is taken back and the drafts stay as they were.
    const spoiled = (d: readonly DraftEntity[]): SheetGraphic => sheet(d.flatMap((x) => (x.shape.type === 'text' ? [text(JSON.stringify(x.shape) === JSON.stringify(drafts[1].shape) ? onPaper(x.shape.p) : { x: 300, y: 260 }, x.shape.text, ref(x.id, 'text', { paper: PAPER }))] : [])));
    const result = await fixDrawings({ drafts, sheets: [drawn(drafts)], redraw: async (d) => [spoiled(d)] });
    expect(result.changes).toEqual([]);
    expect(result.reverted).toHaveLength(1);
    expect(result.drafts).toEqual(drafts);
    expect(result.after).toHaveLength(1);
  });

  it('does not move a text that is not a plain draft, and leaves a kind that needs judgement without a fix', () => {
    const noJac = sheet([text({ x: 60, y: 100 }, 'Living room', ref('a', 'text')), text({ x: 61, y: 100.5 }, 'Kitchen', ref('b', 'text'))]);
    expect(checkDrawings([noJac]).map((f) => [f.kind, f.safeFix])).toEqual([['text-over-text', false]]);
    const outside = sheet([text({ x: 5, y: 100 }, 'Out', ref('a', 'text', { paper: PAPER }))]);
    expect(checkDrawings([outside]).map((f) => [f.kind, f.safeFix])).toEqual([['outside-frame', false]]);
  });

  it('writes only the changed field of the draft into the project file, in its own indent', () => {
    const file = `${JSON.stringify({ name: 'P', drafts: [{ id: 'a', viewId: 'v1', extra: 1, shape: { type: 'text', p: { x: 0, y: 0 }, text: 'T' } }, { id: 'd', viewId: 'v1', shape: { type: 'dimension', textAt: { x: 1, y: 1 }, at: { x: 2, y: 2 } } }] }, null, 2)}\n`;
    const out = patchProjectDrafts(file, [
      { sheet: 'A-101', kind: 'text-over-text', entity: 'a', do: 'move-text', patch: { p: { x: 0.5, y: -0.25 } } },
      { sheet: 'A-101', kind: 'long-leader', entity: 'd', do: 'default-figure-place', patch: { textAt: null } },
    ]);
    const json = JSON.parse(out) as { drafts: { extra?: number; shape: Record<string, unknown> }[] };
    expect(json.drafts[0]).toMatchObject({ extra: 1, shape: { p: { x: 0.5, y: -0.25 }, text: 'T' } });
    expect(json.drafts[1].shape).toEqual({ type: 'dimension', at: { x: 2, y: 2 } });
    expect(out.startsWith('{\n  "name"')).toBe(true);
    expect(out.endsWith('\n')).toBe(true);
    expect(() => patchProjectDrafts(file, [{ sheet: 's', kind: 'long-leader', entity: 'gone', do: 'default-figure-place', patch: { textAt: null } }])).toThrow(/gone/);
  });
});
