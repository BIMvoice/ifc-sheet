/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What a viewport's annotation is cut to: nothing on a viewport that fits its content (the app's `fitExtent`, #140), the crop on one
 * sized by hand. Under a crop a mark goes with its figure: no tick, arrow head, bubble or triangle is printed without it.
 */

import { describe, expect, it } from 'vitest';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import type { ProjectView, SheetViewport } from './document.js';
import type { DraftEntity } from './draft-types.js';
import type { SheetAnnotations } from './sheet-annotations.js';
import { viewportRoom } from './viewport-room.js';

// An elevation 10 m wide and 4 m high, so a 100 mm by 40 mm room at 1:100, its viewport at (200, 150).
const view = { id: 'v', name: 'South', kind: 'elevation', createdAt: 0, scale: 100 } as unknown as ProjectView;
const drawing = { bounds: { min: { x: 0, y: 0 }, max: { x: 10, y: 4 } }, config: { plane: { axis: 'z', position: 0, flipped: false } } } as unknown as Drawing2D;
const viewport = (w = 0, h = 0): SheetViewport => ({ id: 'vp', viewId: 'v', x: 200, y: 150, scale: 100, width: w, height: h, center: null });
const draft = (id: string, shape: object): DraftEntity => ({ id, viewId: 'v', layerId: '0', shape, params: {} }) as unknown as DraftEntity;
const book = { textStyles: [], dimStyles: [] };
const of = (...drafts: DraftEntity[]): SheetAnnotations => ({ drafts, layers: [], groups: [], book, locale: 'en' }) as unknown as SheetAnnotations;

const level = draft('l', { type: 'level', p: { x: 12, y: 2 }, value: 2.7, height: 0.25, ref: { at: { x: 10, y: 2 } } });
const dimension = (x0: number, x1: number) => draft('d', { type: 'dimension', variant: 'aligned', a: { x: x0, y: 1 }, b: { x: x1, y: 1 }, at: { x: x0, y: 1.5 }, height: 0.25 });
const print = (vp: SheetViewport, ...drafts: DraftEntity[]) => viewportRoom(vp, view, drawing, null, of(...drafts));

describe('a viewport that fits its content', () => {
  it('prints a level mark beside the drawing whole, and centres the drawing and the mark on its place', () => {
    const { noted, notedBox, box } = print(viewport(), level);
    expect(noted!.texts.map((t) => t.text)).toEqual(['+2.70']);
    expect(noted!.strokes.some((s) => s.dash && s.runs.length > 0)).toBe(true);
    expect((box!.x + notedBox!.x1) / 2).toBeCloseTo(200, 6);
    expect(box!.w).toBeCloseTo(100, 6);
  });

  it('leaves the drawing where it was when the annotation lies on it', () => {
    const { box, at } = print(viewport(), dimension(2, 6));
    expect(box).toEqual({ x: 150, y: 130, w: 100, h: 40 });
    expect(at!({ x: 5, y: 2 })).toEqual({ x: 200, y: 150 });
  });

  it('leaves a viewport with a centre of its own where it was', () => {
    const { box, noted } = print({ ...viewport(), center: { x: 5, y: 2 } }, level);
    expect(box!.x).toBe(150);
    expect(noted!.texts).toHaveLength(1);
  });
});

describe('a viewport sized by hand is a crop', () => {
  it('leaves off a level mark whose figure is outside it, triangle and line with it', () => {
    const { noted } = print(viewport(100, 40), level);
    expect(noted!.texts).toEqual([]);
    expect(noted!.strokes.flatMap((s) => s.runs)).toEqual([]);
  });

  it('prints the mark when the crop was made large enough for it', () => {
    expect(print(viewport(160, 60), level).noted!.texts).toHaveLength(1);
  });

  it('cuts a dimension that crosses its edge: the line at the edge, no tick outside, the figure printed', () => {
    const { noted } = print(viewport(100, 40), dimension(2, 12));
    expect(noted!.texts.map((t) => t.text)).toEqual(['10.00']);
    const [lines, ...ticks] = noted!.strokes;
    expect(Math.max(...lines.runs.flat().map((p) => p.x))).toBeLessThanOrEqual(250);
    expect(ticks.flatMap((s) => s.runs)).toHaveLength(1);
    expect(ticks[0].runs[0].every((p) => p.x < 180)).toBe(true);
  });

  it('leaves off a dimension whose figure is outside it, with its ticks', () => {
    const { noted } = print(viewport(100, 40), dimension(8, 16));
    expect(noted!.texts).toEqual([]);
    expect(noted!.strokes.flatMap((s) => s.runs)).toEqual([]);
  });

  it('keeps the grid line that crosses it and leaves off the bubble outside', () => {
    const axis = draft('a', { type: 'axis', a: { x: -3, y: 2 }, b: { x: 13, y: 2 }, label: 'A', size: 0.8, height: 0.3, ends: 'both', bubble: 'circle', lineType: 'continuous' });
    const { noted } = print(viewport(100, 40), axis);
    expect(noted!.texts).toEqual([]);
    expect(noted!.strokes).toHaveLength(1);
    expect(noted!.strokes[0].runs[0].map((p) => Math.round(p.x))).toEqual([150, 250]);
  });
});
