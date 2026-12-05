/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The drawing check (#994): the drafting faults of the printed sheets. Add new exports of this area here, not in `../index.ts`. */

export { checkDrawings, checkSheet, countFaults, DEFAULT_MAX_LEADER_MM, DEFAULT_MIN_TEXT_MM, DRAWING_FAULT_KINDS } from '../drawing-check.js';
export type { DrawingCheckCounts, DrawingCheckOptions, DrawingFault, DrawingFaultItem, DrawingFaultKind, DrawingFix, DrawingSeverity } from '../drawing-check.js';
export { describeDrawingFault, describeFixChange } from '../drawing-check-words.js';
export { applySafeFixes, fixDrawings, newFaults } from '../drawing-fix.js';
export type { DraftPatch, DrawingFixChange, FixDrawingsInput, FixDrawingsResult } from '../drawing-fix.js';
export type { SheetRef } from '../sheet-stroke.js';
