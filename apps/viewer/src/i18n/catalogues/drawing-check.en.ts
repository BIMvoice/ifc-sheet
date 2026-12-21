/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/**
 * The drawing check in the app (#994): the list of drafting faults under "What is missing", and its one-step fix. The sentence of
 * each fault is the engine's own (`describeDrawingFault`), the one `ifcsheet check-drawings` prints; only the words around it are here.
 */
export const drawingCheckEn = {
  'drawingCheck.section': 'Drafting faults',
  'drawingCheck.run': 'Check the drawings',
  'drawingCheck.busy': 'Checking…',
  'drawingCheck.progress.views': 'Checking… drawing view {done} of {total}',
  'drawingCheck.progress.sheets': 'Checking… laying out sheet {done} of {total}',
  'drawingCheck.progress.faults': 'Checking… reading sheet {done} of {total}',
  'drawingCheck.cancel': 'Cancel',
  'drawingCheck.stopped': 'The check was stopped. Nothing was changed.',
  'drawingCheck.none': { one: 'No drafting fault on {count} sheet.', other: 'No drafting fault on {count} sheets.' },
  'drawingCheck.count': { one: '{count} drafting fault.', other: '{count} drafting faults.' },
  'drawingCheck.where': '{kind}, {x}, {y} mm',
  'drawingCheck.whereHint': 'Where it is on the paper, in millimetres from the top left corner',
  'drawingCheck.safe': 'safe fix',
  'drawingCheck.fix': { one: 'Fix the safe one', other: 'Fix the {count} safe ones' },
  'drawingCheck.fixHint': 'A figure far from its dimension line goes back on the line; a text over another text moves to the nearest free place. Each fix is drawn and checked again, and one that makes a new fault is taken back. One undo takes them all back.',
  'drawingCheck.fixed': { one: '{count} safe fix applied. One undo takes it back.', other: '{count} safe fixes applied. One undo takes them back.' },
  'drawingCheck.reverted': { one: '{count} fix was taken back: it made a new fault.', other: '{count} fixes were taken back: they made a new fault.' },
  'drawingCheck.nothingFixed': 'No safe fix could be applied.',
  'drawingCheck.leftOut': 'Not printed by the check yet, so not checked: {list}',
  'drawingCheck.failed': 'The drawings could not be checked: {reason}',
  'drawingCheck.refused.noModel': 'Open a model first: the check draws the sheets from it.',
  'drawingCheck.refused.severalModels': 'The drawing check reads one model, and several are open.',
  'drawingCheck.refused.noSheets': 'There is no sheet to check, or the model has no geometry to draw.',
  'drawingCheck.refused.changed': 'The drawings changed while the fixes were being checked, so none was applied. Check the drawings again.',
  'drawingCheck.kind.text-over-text': 'Text over text',
  'drawingCheck.kind.text-over-dimension-line': 'Text over a dimension line',
  'drawingCheck.kind.text-over-cut': 'Text over a cut outline',
  'drawingCheck.kind.over-neighbour-drawing': 'Over another drawing',
  'drawingCheck.kind.outside-frame': 'Outside the frame',
  'drawingCheck.kind.over-title-block': 'Over the title block',
  'drawingCheck.kind.mark-without-figure': 'Mark without its figure',
  'drawingCheck.kind.long-leader': 'Figure far from its line',
  'drawingCheck.kind.text-too-small': 'Text too small',
} as const satisfies Record<string, TranslationValue>;
