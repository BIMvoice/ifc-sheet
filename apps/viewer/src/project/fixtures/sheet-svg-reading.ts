/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** Reading what a rendered sheet SVG draws, for the tests that compare it with the printed PDF. */

/** A section's letter: one capital. */
export const isSectionLetter = (s: string): boolean => s.length === 1 && s >= 'A' && s <= 'Z';

/** The reference under a section's letter to the sheet that prints it, "n / A-301". */
export const isSectionSheetRef = (s: string, sheet: string): boolean => {
  const tail = ` / ${sheet}`;
  return s.endsWith(tail) && Number.isInteger(Number(s.slice(0, -tail.length)));
};

/** Whether an SVG path's `d` is one straight stroke: one move and one line. */
export const isStraightStroke = (d: string): boolean => /^M\s*[-\d.]+[ ,][-\d.]+\s*L\s*[-\d.]+[ ,][-\d.]+$/.test(d.trim());
