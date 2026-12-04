/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The text and dimension styles a graphic standard adds to a project (the app's drafting styles, `apps/viewer/src/drafting/styles.ts`
 * re-exports them). They live here, with the standards (`graphic-standard.ts`), so the app and the command line share one definition.
 * Sizes are paper millimetres.
 */

import type { FigureLeader } from './figure-leader.js';
import type { TextAlign } from './draft-types.js';

export type FontKind = 'sans' | 'serif' | 'mono';
export type TextPlacement = 'above' | 'centered' | 'below';
export type ArrowKind = 'tick' | 'arrow' | 'dot' | 'none';
export type DraftLengthUnit = 'm' | 'cm' | 'mm' | 'ft' | 'ftUS';
export type { FigureLeader };
/** Where an extension line starts: a gap off the object, or a set length back from the dimension line (#976). */
export type ExtensionMode = 'gap' | 'fixed';

export interface TextStyle {
  id: string;
  name: string;
  /** Paper millimetres. */
  height: number;
  font: FontKind;
  bold: boolean;
  italic: boolean;
  /** CSS colour; absent = the entity's layer colour. */
  color?: string;
  /** How the lines are aligned (#977); absent: left, and a leader's towards its line. */
  align?: TextAlign;
}

export interface DimStyle {
  id: string;
  name: string;
  textStyle: string;
  arrow: ArrowKind;
  /** Paper millimetres. */
  arrowSize: number;
  extGap: number;
  extOver: number;
  placement: TextPlacement;
  textGap: number;
  precision: number;
  unit: DraftLengthUnit;
  color?: string;
  /**
   * Paper millimetres from the building to the first string DIMALL places (the next ones follow at a fixed step).
   * Absent in a style saved before the setting existed: DIMALL then uses the default below.
   */
  allOffset?: number;
  /** Where the figure of a linear dimension stands along its line as it reads (#977); absent: its middle. A figure moved by hand stays where it was put. */
  figureAlign?: TextAlign;
  /** The leader of a figure moved off its line (#975, #1018). Absent: straight, as every drawing had it before the setting. */
  figureLeader?: FigureLeader;
  /** Absent: `gap`, the extension lines start `extGap` from the object. */
  extMode?: ExtensionMode;
  /** Paper millimetres from the dimension line toward the object, for `extMode: 'fixed'`; absent: `extOver`, as long below the line as above. */
  extLength?: number;
}

/** The length of an extension line in fixed mode, paper mm, or undefined when the style starts its extension lines at a gap from the object. */
export function fixedExtension(style: Pick<DimStyle, 'extMode' | 'extLength' | 'extOver'>): number | undefined {
  return style.extMode === 'fixed' ? style.extLength ?? style.extOver : undefined;
}

/** The id of the project's own text and dimension style. */
export const STANDARD_STYLE_ID = 'standard';

export const DEFAULT_DIM_STYLE: DimStyle = {
  id: STANDARD_STYLE_ID, name: 'Standard', textStyle: STANDARD_STYLE_ID, arrow: 'tick', arrowSize: 1.5, extGap: 2, extOver: 1.5,
  placement: 'above', textGap: 0.8, precision: 2, unit: 'm',
  // 20 mm: the 8 mm step between strings on top of the 12 mm it used to be, so a row of tags fits between the wall and the first string.
  allOffset: 20,
};
