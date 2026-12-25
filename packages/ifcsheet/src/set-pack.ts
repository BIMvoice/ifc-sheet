/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * "Drawings per sheet: as many as fit": the plans, the elevations and the sections of a new set on as few sheets as hold them, at the
 * scale the set draws them at two to a sheet. A sheet holds the most that stand clear of each other in a grid with room round each for
 * what "Annotate the set" places, so annotating the set does not push it to a larger paper. A group goes on the smallest paper that
 * takes the fewest sheets, no larger than A1 unless the set is on A0 already; one that would not save a sheet is left as it was.
 */

import type { PaperSize, ProjectSheet } from './document.js';
import { SET_PAPERS, drawingArea, viewExtent, type ModelExtent, type SetGroup, type SetRow } from './drawing-set.js';
import { nameOf, type EngineNameKey } from './names.js';
import { gridCells } from './sheet-grid.js';

/** How many drawings a sheet of a new set holds: two, or as many as fit. */
export type DrawingsPerSheet = 'two' | 'fit';
export const DRAWINGS_PER_SHEET: readonly DrawingsPerSheet[] = ['two', 'fit'];

/** The largest paper the drawings are gathered on, unless the set is on a larger one. */
const GATHER_PAPER: PaperSize = 'A1';
/** Paper millimetres a drawing keeps for its annotation beside its size and its title: the dimension strings and marks round a plan, the level marks and tags beside an elevation or a section. Measured on the annotated sample set (`set-pack.bloc.test.ts`). */
const NOTE_ROOM_MM: Partial<Record<SetGroup, { w: number; h: number }>> = { plans: { w: 96, h: 88 }, elevations: { w: 44, h: 6 }, sections: { w: 76, h: 6 } };
/** Paper millimetres between two annotated drawings, and between them and the edge of the drawing area. */
const CLEAR_MM = 5;

type Size = { w: number; h: number };
type Start = Pick<ProjectSheet, 'paper' | 'orientation' | 'frame' | 'templateId'>;

/** How many of `sizes` stand across a sheet of `area` that holds them all with their annotation: the squarest grid with the fewest empty cells; null when none does. */
function columnsFor(sizes: readonly Size[], area: Size, scale: number, note: Size): number | null {
  const fits = (columns: number): boolean => {
    const { widths, heights } = gridCells(sizes, scale, columns);
    const need = (cells: readonly number[], room: number): number => cells.reduce((a, b) => a + b + room + CLEAR_MM, CLEAR_MM);
    return need(widths, note.w) <= area.w && need(heights, note.h) <= area.h;
  };
  const grids = sizes.map((_, i) => { const columns = i + 1, rows = Math.ceil(sizes.length / columns); return { columns, empty: columns * rows - sizes.length, off: Math.abs(columns - rows) }; });
  return grids.sort((a, b) => a.empty - b.empty || a.off - b.off || b.columns - a.columns).find((g) => fits(g.columns))?.columns ?? null;
}

interface Packed { start: Start; sheets: { count: number; columns: number }[] }

/** The fewest sheets of `start` that hold `sizes` in order; null when a drawing does not fit one alone. */
function packOn(sizes: readonly Size[], start: Start, scale: number, note: Size): Packed | null {
  const area = drawingArea(start);
  for (let most = sizes.length; most > 0; most--) {
    const sheets: Packed['sheets'] = [];
    for (let i = 0; i < sizes.length; i += most) {
      const on = sizes.slice(i, i + most);
      const columns = columnsFor(on, area, scale, note);
      if (columns === null) break;
      sheets.push({ count: on.length, columns });
    }
    if (sheets.length === Math.ceil(sizes.length / most)) return { start, sheets };
  }
  return null;
}

const NAMES: Partial<Record<SetGroup, { one: EngineNameKey; many?: EngineNameKey }>> = {
  plans: { one: 'names.sheet.plans', many: 'names.sheet.plansN' }, elevations: { one: 'names.sheet.elevations' }, sections: { one: 'names.sheet.sections', many: 'names.sheet.sectionsN' },
};

/** A row of the set and the sheet it goes on. */
export interface LaidRow extends SetRow { start: Start; sizes: Size[] }

/** `rows`, laid out two drawings to a sheet at the `scales` of their groups, with every group gathered on fewer sheets where that is possible; `templated`: the groups whose sheets start from a template, whose paper is kept. */
export function packedRows<R extends LaidRow>(rows: readonly R[], scales: ReadonlyMap<SetGroup, number>, extent: ModelExtent, templated: ReadonlySet<SetGroup>): R[] {
  return [...new Set(rows.map((r) => r.group))].flatMap((group) => {
    const own = rows.filter((r) => r.group === group);
    const [note, names, scale, start] = [NOTE_ROOM_MM[group], NAMES[group], scales.get(group), own[0].start];
    if (!note || !names || scale === undefined) return own;
    const views = own.flatMap((r) => r.members);
    const sizes = views.map((v) => viewExtent(v, extent));
    const last = Math.max(SET_PAPERS.indexOf(GATHER_PAPER), SET_PAPERS.findIndex((p) => p === start.paper));
    const starts = templated.has(group) ? [start] : SET_PAPERS.slice(0, last + 1).map((paper) => ({ ...start, paper }));
    // The papers go up in size, so the first of those with the fewest sheets is the smallest.
    const best = starts.reduce<Packed | null>((held, on) => { const made = packOn(sizes, on, scale, note); return made && (!held || made.sheets.length < held.sheets.length) ? made : held; }, null);
    if (!best || best.sheets.length >= own.length || (best.sheets.length > 1 && !names.many)) return own;
    let from = 0;
    return best.sheets.map(({ count, columns }, i): R => {
      const at = from;
      from += count;
      // One drawing, or two side by side, stand as on any sheet of the set.
      const grid = count === 1 || (count === 2 && columns === 2) ? {} : { columns };
      return { ...own[0], name: names.many && best.sheets.length > 1 ? nameOf(names.many, { n: i + 1 }) : nameOf(names.one), members: views.slice(at, from), sizes: sizes.slice(at, from), start: { ...best.start, ...grid } };
    });
  });
}
