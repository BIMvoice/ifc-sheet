/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * DIMALL's vocabulary: the parts of a plan the planner reads (wall, door and
 * window cut outlines, one entry per model element) and the dimension strings
 * it plans. Everything is in the view's drawing units (metres) except the
 * paper distances, which are millimetres on paper.
 */

import type { Pt } from '../draft-types.js';

/** A filler is what else a plan cuts that can stand in a wall's line (a column, cladding, a mullion or a pane): it closes a gap in the outline and is never measured. */
export type PartKind = 'wall' | 'door' | 'window' | 'filler' | 'slab' | 'roof';

/** A model element of a plan with the outlines it is cut in. */
export interface PlanPart {
  id: number;
  kind: PartKind;
  rings: Pt[][];
  /** A door's or window's whole body seen from above, drawing space, when the model's mesh is at hand: what the plan's cut misses of a round or shaped window. A wall's four corners, when it is longer than its cut (`cut-short.ts`). */
  body?: Pt[];
}

export interface DimensionSettings {
  /** Drawing units per paper millimetre. */
  paperUnit: number;
  /** Paper millimetres from the building to the first string. */
  firstMm?: number;
  /** Paper millimetres from one string to the next. */
  stepMm?: number;
  /** Text height in drawing units. */
  textHeight: number;
  /** Boxes of what the view already carries beyond the walls (tags with their leaders, notes), drawing space: the strings stand beyond the ones in front of their facade. */
  clear?: readonly { x0: number; y0: number; x1: number; y1: number }[];
  /** The lines the plan draws, solid and dashed: a string stands beyond the balcony, canopy or steps its line would cross (`past-lines.ts`). */
  lines?: readonly { a: Pt; b: Pt }[];
}

export type StringKind = 'inner' | 'middle' | 'overall';

/** One string of dimensions along a facade: the points it measures between, and the line it runs on. */
export interface PlannedString {
  /** Names the facade run and the kind, so a rerun finds the string again. */
  key: string;
  kind: StringKind;
  /** The facade's direction (along the string) and outward normal, drawing space. */
  along: Pt;
  outward: Pt;
  /** The measured points, ordered along the string, on the facade's outer face. */
  points: Pt[];
  /** Drawing units from the outer face to the string's line. */
  offset: number;
  /** Per span: the part (door or window) whose width the span measures, else null. */
  measures: (number | null)[];
  /** A figure that does not fit along its span is written unrotated beside the line, centred on its span (detail strings): on this side of the line first, +1 outward, -1 toward the face. */
  upright?: 1 | -1;
}

export interface DimensionPlan {
  /** A string that would repeat one it stands beside, point for point, is not among them and not counted as left out. */
  strings: PlannedString[];
  /** The screen's signs where a detail of a section or elevation is drawn (`figureUp`); absent: a plan's. */
  frame?: { up: 1 | -1; right: 1 | -1 };
  /** Facades with nothing to dimension (no opening and no cross wall). */
  skippedFacades: number;
  /** Strings left out: their line would run through the building (a notch or a courtyard facade), a wall apart from it runs out across their line further than they may move to clear it (a site wall), or their facade is not on the walls' axes and its figures could not be trusted. */
  droppedStrings: number;
  /** Doors and windows left out of the strings because the plan does not show exactly where their edges are. */
  droppedOpenings: number;
  /** How far the building's main direction is turned from the drawing's x axis, radians. */
  angle: number;
  /** The building's outer outline, drawing space; empty when there are no walls. */
  outline: Pt[];
}
