/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A detail's crop stops its drawing, not its dimensions: DIMALL at 1:20 and finer puts a wall's layer chain beyond the edge the crop
 * cuts it at (`dimall/detail-plan.ts`), and the sheet prints that dimension whole, figure, ticks and lines, past the box. A drafted
 * line or a text of the same detail is still cut by the box, and a view that is not a detail cuts its dimensions as before.
 */

import { describe, expect, it } from 'vitest';
import type { Point2D } from '@ifc-lite/drawing-2d';
import type { ProjectView, SheetViewport } from './document.js';
import { DEFAULT_DIM_STYLE } from './draft-styles.js';
import type { DraftEntity, Pt } from './draft-types.js';
import { viewportAnnotations, type SheetAnnotations } from './sheet-annotations.js';

// A detail at 1:20 (a drawing metre is 50 paper mm), the drawing's origin at paper (100, 100), y up the paper; its box shows drawing 0..1 by 0..1.
const vp = { id: 'vp', viewId: 'v', x: 100, y: 100, scale: 20 } as unknown as SheetViewport;
const at = (p: Pt): Point2D => ({ x: 100 + p.x * 50, y: 100 - p.y * 50 });
const box = { x: 100, y: 50, w: 50, h: 50 };
const plan = { id: 'v', kind: 'plan', name: 'Plan', createdAt: 0 } as unknown as ProjectView;
const detail = { ...plan, detail: { of: 'p', min: { x: 0, y: 0 }, max: { x: 1, y: 1 }, number: 1 } } as unknown as ProjectView;
// The chain under the wall's foot at y 0, its line 0.4 m below: past the box's bottom edge. The level mark stands beside the box.
const drafts = [
  { id: 'dim', viewId: 'v', layerId: 'L', shape: { type: 'dimension', variant: 'aligned', a: { x: 0.3, y: 0 }, b: { x: 0.6, y: 0 }, at: { x: 0.45, y: -0.4 }, height: 0.05 }, params: {} },
  { id: 'note', viewId: 'v', layerId: 'L', shape: { type: 'text', p: { x: 0.45, y: -0.6 }, text: 'Note', height: 0.05, rotation: 0 }, params: {} },
  { id: 'level', viewId: 'v', layerId: 'L', shape: { type: 'level', p: { x: 1.3, y: 0.5 }, value: 2.7, height: 0.05, ref: { at: { x: 1, y: 0.5 } } }, params: {} },
] as DraftEntity[];
const print = (view: ProjectView, shown = drafts) => viewportAnnotations(
  { view, vp, at, frame: { kx: 1, ky: -1 }, box },
  { drafts: shown, layers: [], groups: [], book: { textStyles: [], dimStyles: [DEFAULT_DIM_STYLE] }, locale: 'en' } satisfies SheetAnnotations,
);

describe('a detail\'s dimensions on the engine\'s sheet', () => {
  it('print whole past the box, while a text past it is left off', () => {
    const texts = print(detail).texts.map((t) => t.text);
    expect(texts).toContain('0.30');
    expect(texts).not.toContain('Note');
    // The dimension line, at drawing y -0.4, is paper y 120: below the box (50..100).
    expect(print(detail).strokes.some((s) => s.runs.some((r) => r.some((p) => p.y > 110)))).toBe(true);
  });

  it('has its level marks beside it, each with its triangle and its line to the drawing', () => {
    const out = print(detail);
    expect(out.texts.map((t) => t.text)).toContain('+2.70');
    expect(out.strokes.some((s) => s.fill === true && s.runs[0].every((p) => p.x > 150))).toBe(true);
    expect(out.strokes.some((s) => s.dash && s.runs.some((r) => r[0].x === 150 && r[1].x === 165))).toBe(true);
    expect(print(plan).texts.map((t) => t.text)).not.toContain('+2.70');
  });

  it('leaves off a mark saved as the top of the building where the detail ends, and prints one a person placed there', () => {
    const mark = (y: number, value: number, params: DraftEntity['params']) => [{ ...drafts[2], id: `m${value}`, shape: { ...drafts[2].shape, p: { x: 1.3, y }, value, ref: { at: { x: 1, y } } }, params }] as DraftEntity[];
    const shown = (marks: DraftEntity[], view = detail) => print(view, marks).texts.map((t) => t.text);
    expect(shown(mark(1, 3.7, { levelAll: 'top' }))).toEqual([]);
    // Annotated from the whole drawing, the mark stands at the roof, past the detail's edge.
    expect(shown(mark(4, 6.52, { levelAll: 'top' }))).toEqual([]);
    expect(shown(mark(1, 3.7, {}))).toEqual(['+3.70']);
    // A storey at the detail's edge, and a building that ends inside the detail.
    expect(shown(mark(1, 3.7, { levelAll: 'level:370' }))).toEqual(['+3.70']);
    expect(shown(mark(0.8, 3.5, { levelAll: 'top' }))).toEqual(['+3.50']);
  });

  it('are cut by the box on a view that is not a detail, as before', () => {
    expect(print(plan).texts.map((t) => t.text)).not.toContain('0.30');
  });
});
