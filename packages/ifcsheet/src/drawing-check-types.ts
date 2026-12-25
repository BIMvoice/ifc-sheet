/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The types of the drawing check (#994): the faults it lists on the printed sheets (`drawing-check.ts`). */

import type { Point2D } from '@ifc-lite/drawing-2d';
import type { PaperBox } from './title-clear.js';

/** The kinds of fault, in the order the list is sorted by. */
export const DRAWING_FAULT_KINDS = [
  'text-over-text',
  'text-over-dimension-line',
  'text-over-level-line',
  'text-over-cut',
  'over-neighbour-drawing',
  'outside-frame',
  'over-title-block',
  'mark-without-figure',
  'long-leader',
  'text-too-small',
] as const;

export type DrawingFaultKind = (typeof DRAWING_FAULT_KINDS)[number];

export type DrawingSeverity = 'error' | 'warning';

/** One thing a fault is about: a printed text, a stroke of a drafted entity, a viewport's drawing or a cut outline. */
export interface DrawingFaultItem {
  what: 'text' | 'stroke' | 'viewport' | 'cut';
  /** A text's words. */
  text?: string;
  /** The drafted entity's id (`DraftEntity.id`), where the thing belongs to one. */
  entity?: string;
  /** The view the drafted entity is on, or the viewport's view. */
  viewId?: string;
  /** The drafted entity's shape type (`dimension`, `text`, `level`, ...). */
  shape?: string;
  /** Which part of a dimension: its line, tick or figure. */
  part?: string;
}

/**
 * A fix that is safe to apply by itself (`drawing-fix.ts`): it changes one drafted entity and the check, run again on the drawn result,
 * finds no fault that was not there before (`fixDrawings` takes back a fix for which it does).
 * - `default-figure-place`: the dimension's figure goes back to its own place on its line (the dimension's `textAt` is dropped).
 * - `move-text`: a plain text moves to the nearest place on the paper that is clear of every other text, line, view and the frame: `byMm`
 *   on the paper, `by` the same move in the view's drawing metres.
 */
export type DrawingFix =
  | { do: 'default-figure-place'; entity: string }
  | { do: 'move-text'; entity: string; byMm: Point2D; by: Point2D };

export interface DrawingFault {
  /** The sheet's number and id. */
  sheet: string;
  sheetId: string;
  kind: DrawingFaultKind;
  severity: DrawingSeverity;
  /** Where on the paper, mm from its top-left corner. */
  at: Point2D;
  /** What the fault covers on the paper, mm. */
  box: PaperBox;
  items: DrawingFaultItem[];
  /** Whether a fix that is safe to apply by itself exists (`fix` says which); `fixDrawings` applies it. */
  safeFix: boolean;
  /** The safe fix, where there is one. */
  fix?: DrawingFix;
  /** The kind's one number, where it has one: a leader's length or a text's height, paper mm. */
  value?: number;
}

export interface DrawingCheckOptions {
  /** The longest leader a dimension figure may carry, paper mm (default 15). */
  maxLeaderMm?: number;
  /** The smallest text height, paper mm (default 1.8). */
  minTextMm?: number;
}

export const DEFAULT_MAX_LEADER_MM = 15;
export const DEFAULT_MIN_TEXT_MM = 1.8;

export const SEVERITY_OF: Readonly<Record<DrawingFaultKind, DrawingSeverity>> = {
  'text-over-text': 'error',
  'text-over-dimension-line': 'error',
  'text-over-level-line': 'error',
  'text-over-cut': 'warning',
  'over-neighbour-drawing': 'error',
  'outside-frame': 'error',
  'over-title-block': 'error',
  'mark-without-figure': 'error',
  'long-leader': 'warning',
  'text-too-small': 'warning',
};

/** A fault as a rule finds it: the sheet and the severity are added by `checkDrawings`. */
export type FoundFault = Omit<DrawingFault, 'sheet' | 'sheetId' | 'severity' | 'safeFix' | 'fix'>;
