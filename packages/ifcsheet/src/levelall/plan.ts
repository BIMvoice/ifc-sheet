/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * LEVELALL's planner: the level marks a section or elevation still needs, one
 * at each storey level the view shows and one at the top of the building, all
 * on one vertical line outside the building, clear of what stands beside it:
 * on the side where they reach least far out, else the one with more room. Each
 * mark references the point on the building's outline at its height, so its
 * number is the model's and follows it; the symbol stays on the line. Each mark
 * prints the name of its storey beside the figure (#979). Marks too close in
 * height to stand side by side take the next line outward, the lower mark
 * outside the higher, so a thin line to a mark never crosses another's text.
 * Pure and deterministic.
 */

import type { AnnotationShape, Pt } from '../draft-types.js';
import type { ProjectLevel } from '../document.js';
import { levelLabel, storeyNameOf } from '../level-names.js';
import { tableWidthEm } from '../text-advance.js';
import type { SheetLocale } from '../units-and-numbers.js';
import { floorAboveDatum, projectDatum } from '../level-datum.js';

export type LevelShape = Extract<AnnotationShape, { type: 'level' }>;

export interface LevelsInput {
  /** The storeys of the project: name, elevation and floor (metres). */
  levels: readonly Pick<ProjectLevel, 'name' | 'elevation' | 'floorY' | 'floorZ'>[];
  /** The width of a line of text in ems (the app measures with the browser's font); absent: the engine's width table. */
  widthOf?: (line: string) => number;
  /** +1 when drawing x grows rightward on the paper, -1 when the view is mirrored (a side cut): the symbol's long side and the label run toward paper right. Absent: +1. */
  screenRight?: 1 | -1;
  /** How the figures are written; absent: English. */
  locale?: SheetLocale;
  /** The building's extent in the view, drawing coordinates (y is the height). */
  bounds: { x0: number; y0: number; x1: number; y1: number };
  /** Where a detail's area ends at the top: a building that reaches it goes on above, and has no top in this view. */
  cropTop?: number;
  /** Level marks the view already has (symbol and the height each reads). */
  existing: readonly LevelShape[];
  /** Boxes of the other annotation on the view, which a side's room is measured against. */
  taken: readonly { x0: number; y0: number; x1: number; y1: number }[];
  textHeight: number;
  /**
   * The height a drawing point stands for (metres): the view's own reading (`levelAt`), the one a mark reads once it is dragged. A
   * section's drawing y is measured from its plane's origin, not from the model's zero, so a level's height is not its drawing y (#675);
   * and it is a height above the project's ±0.00 (`levelMarkAt`: the meshes' frame's shift added back, the datum taken off), the
   * frame each level's floor is placed in (`floorAboveDatum`). Absent: the drawing's y is the height.
   */
  heightAt?: (p: Pt) => number;
  /** Whether the building ends in a parapet in this view (`parapetAtTop`): the mark at its top says so. */
  parapet?: boolean;
  /** Drawing units per paper millimetre. */
  paperUnit: number;
}

export interface PlannedLevel {
  key: string;
  shape: LevelShape;
}

export interface LevelsPlan {
  marks: PlannedLevel[];
  side: 'left' | 'right';
  /** Marks the view already had at those heights. */
  already: number;
}

/** Paper millimetres between the building and the line of marks. */
export const LEVEL_OFFSET_MM = 12;
/** Heights closer than this are the same level (metres). */
const SAME_HEIGHT = 0.01;

/** The symbol reaches one text height left of its point and five right (`annotation.ts`); its label starts 1.3 heights right of the point. */
const REACH_LEFT = 1, REACH_RIGHT = 5, LABEL_START = 1.3;
/** Text heights a mark takes up from its line, to the top of the figure that stands over the triangle, and down, each with a margin. */
const BAND_UP = 2.4, BAND_DOWN = 1.4;
/** Text heights between a mark's right end and the next line of marks. */
const COLUMN_GAP = 0.8;

/** How far a side of the building is free of other annotation, over the height of the building. */
function room(side: 'left' | 'right', input: LevelsInput): number {
  const { bounds: b, taken } = input;
  const beside = taken.filter((r) => r.y0 < b.y1 && r.y1 > b.y0 && (side === 'left' ? r.x1 <= b.x0 + 1e-9 : r.x0 >= b.x1 - 1e-9));
  if (beside.length === 0) return Infinity;
  return side === 'left' ? b.x0 - Math.max(...beside.map((r) => r.x1)) : Math.min(...beside.map((r) => r.x0)) - b.x1;
}

/**
 * Each level's key, saved with its mark (`levelAll`): `level:` and its stated Elevation in centimetres, the key LEVELALL has always
 * given it. Two buildings' storeys of one Elevation stand at two floors and are two marks: the lowest keeps the key and each higher
 * one takes `:2`, `:3` after it, so no mark made before loses its key.
 */
function levelKeys(levels: LevelsInput['levels'], datum: number | null): string[] {
  const order = levels.map((l, i) => ({ i, at: floorAboveDatum(l, datum) })).sort((p, q) => p.at - q.at || p.i - q.i);
  const taken = new Map<string, number>();
  const keys: string[] = [];
  for (const { i } of order) {
    const key = `level:${Math.round(levels[i].elevation * 100)}`;
    const n = (taken.get(key) ?? 0) + 1;
    taken.set(key, n);
    keys[i] = n === 1 ? key : `${key}:${n}`;
  }
  return keys;
}

/**
 * How much further out than its place at the building the line of marks stands on `side` to be clear of what the view carries there: a
 * section's dimension strings, a row of tags. `spots` are the marks' heights and columns, `width` the reach of a mark.
 */
function pushOut(side: 'left' | 'right', input: LevelsInput, spots: readonly { y: number; column: number }[], width: number): number {
  const { bounds: b, textHeight: h } = input;
  const beside = input.taken.map((r) => ({ near: side === 'right' ? r.x0 - b.x1 : b.x0 - r.x1, far: side === 'right' ? r.x1 - b.x1 : b.x0 - r.x0, y0: r.y0, y1: r.y1 }));
  const pitch = width + COLUMN_GAP * h;
  let push = 0;
  // Each round goes past at least one more box, so it ends.
  for (let moved = true; moved;) {
    moved = false;
    for (const spot of spots) for (const r of beside) {
      const near = LEVEL_OFFSET_MM * input.paperUnit + push + spot.column * pitch;
      if (r.near >= near + width - 1e-9 || r.far <= near + 1e-9 || r.y0 >= spot.y + BAND_UP * h || r.y1 <= spot.y - BAND_DOWN * h) continue;
      push += r.far - near + COLUMN_GAP * h;
      moved = true;
    }
  }
  return push;
}

export function planLevels(input: LevelsInput): LevelsPlan {
  const { bounds: b, textHeight: h } = input;
  const roomier = room('left', input) > room('right', input) ? 'left' : 'right';
  let edge = roomier === 'right' ? b.x1 : b.x0;
  // Height = h0 + slope * y along the line of marks: invert it to find the drawing y of a level's height.
  const heightAt = input.heightAt ?? ((p: Pt) => p.y);
  const h0 = heightAt({ x: edge, y: 0 });
  const slope = heightAt({ x: edge, y: 1 }) - h0;
  const yOf = (height: number): number => (Math.abs(slope) < 1e-9 ? height : (height - h0) / slope);
  const datum = projectDatum(input.levels);
  const keys = levelKeys(input.levels, datum);
  const heights: { key: string; y: number }[] = [
    ...input.levels.map((l, i) => ({ key: keys[i], y: yOf(floorAboveDatum(l, datum)) })).filter((l) => l.y >= b.y0 - SAME_HEIGHT && l.y <= b.y1 + SAME_HEIGHT),
    ...(input.cropTop !== undefined && b.y1 >= input.cropTop - SAME_HEIGHT ? [] : [{ key: 'top', y: b.y1 }]),
  ].sort((p, q) => p.y - q.y);
  const widthOf = input.widthOf ?? tableWidthEm;
  const locale = input.locale ?? 'en';
  const valueAt = (y: number): number => heightAt({ x: edge, y });
  const parapetOf = (key: string, y: number): { parapet?: number } => (key === 'top' && input.parapet ? { parapet: valueAt(y) } : {});
  const labelOf = (l: { key: string; y: number }): string => levelLabel(locale, { value: valueAt(l.y), storeyName: storeyNameOf({ value: valueAt(l.y) }, input.levels) ?? undefined, ...parapetOf(l.key, l.y) });
  // How far right of its point the longest mark reaches: the symbol, or its figure and name, whichever is longer.
  const reach = Math.max(REACH_RIGHT * h, ...heights.map((l) => (LABEL_START + widthOf(labelOf(l))) * h));
  const kept: { key: string; y: number }[] = [];
  let already = 0;
  for (const level of heights) {
    // A level that is the same height as one already planned (the top of the building at a storey) is one mark.
    if (kept.some((m) => Math.abs(m.y - level.y) < SAME_HEIGHT)) continue;
    if (input.existing.some((m) => Math.abs((m.ref?.at.y ?? m.p.y) - level.y) < SAME_HEIGHT)) { already++; continue; }
    kept.push(level);
  }
  // Highest first: a mark whose figure would reach the line of one already placed stands outside it, and of the lines out to it none crosses that figure.
  const placed: { column: number; y: number }[] = [];
  const columnOf = (y: number): number => {
    for (let column = 0; ; column++) if (!placed.some((t) => t.column >= column && Math.abs(t.y - y) < BAND_UP * h)) return column;
  };
  const higherFirst = (p: { y: number }, q: { y: number }): number => (slope >= 0 ? q.y - p.y : p.y - q.y);
  // By the mark itself: two marks never share a column through a shared key.
  const column = new Map<{ key: string; y: number }, number>();
  for (const level of [...kept].sort(higherFirst)) {
    const c = columnOf(level.y);
    placed.push({ column: c, y: level.y });
    column.set(level, c);
  }
  const width = REACH_LEFT * h + reach;
  const spots = kept.map((level) => ({ y: level.y, column: column.get(level) ?? 0 }));
  const push = { left: pushOut('left', input, spots, width), right: pushOut('right', input, spots, width) };
  const side = Math.abs(push.left - push.right) < 1e-9 ? roomier : push.left < push.right ? 'left' : 'right';
  edge = side === 'right' ? b.x1 : b.x0;
  const gap = LEVEL_OFFSET_MM * input.paperUnit + push[side];
  // The symbol's long side and its label run toward paper right (drawing +x unless the view is mirrored): they face the building on the left of an unmirrored view and on the right of a mirrored one, and there they need the whole reach between mark and building.
  const facing = (side === 'left') === ((input.screenRight ?? 1) === 1);
  const away = facing ? reach : REACH_LEFT * h;
  const x = side === 'right' ? b.x1 + gap + away : b.x0 - gap - away;
  const pitch = (width + COLUMN_GAP * h) * (side === 'right' ? 1 : -1);
  const marks = kept.map((level): PlannedLevel => {
    const at: Pt = { x: edge, y: level.y };
    return { key: level.key, shape: { type: 'level', p: { x: x + (column.get(level) ?? 0) * pitch, y: level.y }, value: heightAt(at), height: h, ref: { at }, showName: true, ...parapetOf(level.key, level.y) } };
  });
  return { marks, side, already };
}
