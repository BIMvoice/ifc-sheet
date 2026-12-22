/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The paper of the starting set and the rows that go on it. A set is on one
 * paper, the smallest on which every plan row reaches 1:100 as a pair and
 * every single view of the other rows does. A row of two views other than
 * plans that does not reach 1:100 as a pair is split into one sheet per view
 * instead of raising the paper for the whole set. Plans print in pairs, but
 * not at the price of A0: when the pairs would need A0 and one plan per sheet
 * reaches 1:100 on A1, the plans are split on A1 (decided
 * 2026-12-18: a sample model's two plans stacked need 583 mm of height where A1 has
 * 524, so it went on A0; now it is one plan per A1 sheet). Rows that fit as a
 * pair are never split. When even a single view is too large for the largest
 * paper, the set is made on that paper unsplit. A row of its own (`SetRow.alone`,
 * a foundation plan) is laid out after the others on the paper they chose: it
 * neither raises that paper nor is split or renumbered.
 */

import { nameOf, type EngineNameKey } from './names.js';
import { SET_PAPERS, TARGET_SCALE, drawingArea, fitsScale, fittingScale, viewExtent, type ModelExtent, type SetGroup, type SetRow } from './drawing-set.js';
import type { PaperSize } from './document.js';

/** What a set is laid out as: its rows (some possibly split), the one paper, and per group whether its drawings fit. */
export interface SetLayout {
  rows: SetRow[];
  papers: Map<SetGroup, { paper: PaperSize; fits: boolean }>;
}

type Size = { w: number; h: number };
const reaches = (sizes: readonly Size[], area: Size): boolean => fittingScale(sizes, area) <= TARGET_SCALE;

/** The name of a facade sheet that holds one direction. */
const DIRECTION_NAMES: Record<string, EngineNameKey> = { south: 'names.view.south', north: 'names.view.north', east: 'names.view.east', west: 'names.view.west' };

/** `row` as one row per view, named like the sheets of its group. */
function splitRow(row: SetRow): SetRow[] {
  return row.members.map((view) => ({
    ...row,
    members: [view],
    name: view.kind === 'elevation' && DIRECTION_NAMES[view.direction] ? nameOf(DIRECTION_NAMES[view.direction]) : row.name,
  }));
}

/** Plans and sections of a group that has several sheets are numbered (`Floor plans 3`), as the starting set numbers them. */
function renumbered(rows: SetRow[]): SetRow[] {
  const counted: Partial<Record<SetGroup, number>> = {};
  const total = (g: SetGroup) => rows.filter((r) => r.group === g).length;
  return rows.map((row) => {
    if (row.group !== 'plans' && row.group !== 'sections') return row;
    const n = (counted[row.group] = (counted[row.group] ?? 0) + 1);
    const base = row.group === 'plans' ? 'names.sheet.plans' : 'names.sheet.sections';
    const numbered = row.group === 'plans' ? 'names.sheet.plansN' : 'names.sheet.sectionsN';
    return { ...row, name: total(row.group) > 1 ? nameOf(numbered, { n }) : nameOf(base) };
  });
}

/** The rows of the set on `paper`: a row of several views other than plans (plans too, with `splitPlans`) that does not reach 1:100 together, but does one by one, is split; null when a row cannot be made to reach it. */
function rowsOn(rows: readonly SetRow[], extent: ModelExtent, paper: PaperSize, splitPlans = false): SetRow[] | null {
  const area = drawingArea(paper);
  const out: SetRow[] = [];
  let split = false;
  for (const row of rows) {
    const sizes = row.members.map((v) => viewExtent(v, extent));
    if (reaches(sizes, area)) out.push(row);
    // Plans are printed as pairs: a plan row never splits, it raises the paper.
    else if ((splitPlans || row.group !== 'plans') && row.members.length > 1 && sizes.every((s) => reaches([s], area))) { out.push(...splitRow(row)); split = true; }
    else return null;
  }
  return split ? renumbered(out) : out;
}

/** `rows` with each row of its own put back after the last row of the groups that came before it in `all`. */
function withAlone(rows: readonly SetRow[], all: readonly SetRow[]): SetRow[] {
  const out = [...rows];
  all.forEach((row, i) => {
    if (!row.alone) return;
    const before = new Set(all.slice(0, i).map((r) => r.group));
    let at = 0;
    out.forEach((r, j) => { if (before.has(r.group)) at = j + 1; });
    out.splice(at, 0, row);
  });
  return out;
}

/** The layout of the starting set: the smallest paper on which every row, split where that is what makes it fit, reaches 1:100. */
export function setLayout(all: readonly SetRow[], extent: ModelExtent): SetLayout {
  const rows = all.filter((r) => !r.alone);
  const groups = [...new Set(all.map((r) => r.group))];
  const largest = SET_PAPERS[SET_PAPERS.length - 1];
  const below = SET_PAPERS.filter((p) => p !== largest);
  // Plans in pairs below the largest paper; else one plan per sheet on the paper just below it (A1, not a smaller one: the set
  // keeps the paper its pairs nearly fit); else the largest paper, plans in pairs.
  const tries: [PaperSize, boolean][] = [...below.map((p): [PaperSize, boolean] => [p, false]), [below[below.length - 1], true], [largest, false]];
  for (const [paper, splitPlans] of tries) {
    const made = rowsOn(rows, extent, paper, splitPlans);
    if (made) return { rows: withAlone(made, all), papers: new Map(groups.map((g) => [g, { paper, fits: true }])) };
  }
  // Even one view is larger than the largest paper at 1:100: today's answer, that paper, and per group whether it holds at the coarsest scale.
  const paper = SET_PAPERS[SET_PAPERS.length - 1];
  const area = drawingArea(paper);
  const fits = (group: SetGroup) => all.filter((r) => r.group === group).every((r) => {
    const sizes = r.members.map((v) => viewExtent(v, extent));
    return fitsScale(sizes, area, fittingScale(sizes, area));
  });
  return { rows: [...all], papers: new Map(groups.map((g) => [g, { paper, fits: fits(g) }])) };
}
