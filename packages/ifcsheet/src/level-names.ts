/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The storey name a level mark prints beside its figure (#979): "+2,70 Dachgeschoss". The name is read from the model's storeys when the
 * mark is drawn, never saved with it, so a storey renamed in the model is renamed on the drawing the next time the model loads. A mark
 * on a plan names its storey by the reference; a mark on a section or elevation by its height: the storey whose floor stands there. A
 * mark at no storey's height (a ridge, a hand mark between floors) prints the figure alone, and one LEVELALL set at the top of a parapet
 * says so.
 *
 * One module for the sheet (`sheet-marks.ts`), the app's screen and DXF (`AnnotationGraphics.tsx`) and the placement of LEVELALL, so they
 * print the same words.
 */

import type { ProjectLevel, ProjectView } from './document.js';
import { formatLevel } from './dimension-layout.js';
import type { LevelMarkShape } from './draft-types.js';
import { floorAboveDatum, projectDatum } from './level-datum.js';
import { isUnnamedLevelName } from './names.js';
import { intlLocaleOf, type SheetLocale } from './units-and-numbers.js';

/** The storeys of the project, as far as a name needs them. */
export type NamedLevel = Pick<ProjectLevel, 'name' | 'elevation' | 'floorY' | 'floorZ'> & Partial<Pick<ProjectLevel, 'storeyGlobalIds' | 'storeyName'>>;

/** Heights closer than this (metres) are one level; the same as LEVELALL's. */
export const LEVEL_NAME_TOLERANCE = 0.01;
/** A name longer than this (characters) is cut, with an ellipsis: it never runs on beyond what the layout measured. */
export const LEVEL_NAME_MAX = 24;

/** The name of the storey a mark stands at, else null. */
export function storeyNameOf(shape: Pick<LevelMarkShape, 'value' | 'ref'>, levels: readonly NamedLevel[]): string | null {
  const storey = shape.ref?.storey;
  if (storey !== undefined) {
    // A name saved before the level was named with its building (`Parter`, now `Parter (Casa)`) is its storeys' own name.
    const named = levels.find((l) => l.storeyGlobalIds?.includes(storey) || l.name === storey || l.storeyName === storey);
    return named && named.name.trim() ? named.name : null;
  }
  // A mark's number is a height above the project's ±0.00 (`levelMarkAt`): the floor's own height above it (`floorAboveDatum`) first,
  // and only where no floor is, a storey's Elevation. Two buildings' storeys of one Elevation stand at their own floors: a mark at one's
  // floor is not named by the other's Elevation.
  const datum = projectDatum(levels);
  return nearestName(levels, (l) => floorAboveDatum(l, datum), shape.value) ?? nearestName(levels, (l) => l.elevation, shape.value);
}

/** The name of the level whose `height` is nearest `value`, within `LEVEL_NAME_TOLERANCE`; null for none. */
function nearestName(levels: readonly NamedLevel[], height: (l: NamedLevel) => number, value: number): string | null {
  let best: NamedLevel | null = null;
  let gap = Infinity;
  for (const l of levels) {
    const d = Math.abs(height(l) - value);
    if (d <= LEVEL_NAME_TOLERANCE && d < gap && l.name.trim()) { best = l; gap = d; }
  }
  return best ? best.name : null;
}

/** Whether `shape` prints its storey's name in `view`: the view's own switch over the mark's. */
export function printsLevelName(shape: Pick<LevelMarkShape, 'showName'>, view: Pick<ProjectView, 'levelNames'> | undefined): boolean {
  return view?.levelNames ?? shape.showName === true;
}

/** `shape` with the storey name it prints in `view` read from `levels`; the same object when it prints none. Anything but a level mark is returned as it is. */
export function withLevelName<T extends { type: string }>(shape: T, view: Pick<ProjectView, 'levelNames'> | undefined, levels: readonly NamedLevel[] | undefined): T {
  if (shape.type !== 'level') return shape;
  const mark = shape as unknown as LevelMarkShape;
  const prints = printsLevelName(mark, view);
  // A view without names has no word for the parapet either.
  if (!prints && mark.parapet !== undefined) {
    const { parapet: _hidden, ...figure } = mark;
    return withLevelName(figure as unknown as T, view, levels);
  }
  const stored = levels && prints ? storeyNameOf(mark, levels) : null;
  // A level the model gives no name is named by its height, which the mark prints already.
  const name = levels?.some((l) => l.name === stored && isUnnamedLevelName(l.name, l.elevation)) ? null : stored;
  if (name === null) {
    if (mark.storeyName === undefined) return shape;
    const { storeyName: _derived, ...plain } = mark;
    return plain as unknown as T;
  }
  return { ...mark, storeyName: name } as unknown as T;
}

/** A name as it is printed: one line, cut to `LEVEL_NAME_MAX` characters. */
export function clippedName(name: string): string {
  const one = name.replace(/\s+/g, ' ').trim();
  return one.length > LEVEL_NAME_MAX ? `${one.slice(0, LEVEL_NAME_MAX - 1).trimEnd()}…` : one;
}

/** The word for the top of the parapet, in the language the sheet's figures are written in: Romanian or English, as the schedules' words (`joinery-words.ts`). */
const parapetWord = (locale: SheetLocale): string => (/^ro\b/i.test(intlLocaleOf(locale)) ? 'Atic' : 'Top of parapet');

/** What a level mark prints: its figure, and after it the name of its storey, or that it is the top of the parapet. */
export function levelLabel(locale: SheetLocale, shape: Pick<LevelMarkShape, 'value' | 'storeyName' | 'parapet'>): string {
  const figure = formatLevel(locale, shape.value);
  if (shape.storeyName) return `${figure} ${clippedName(shape.storeyName)}`;
  return shape.parapet !== undefined && Math.abs(shape.parapet - shape.value) <= LEVEL_NAME_TOLERANCE ? `${figure} ${parapetWord(locale)}` : figure;
}
