/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** How a reload or WHATCHANGED shows what changed: clouds, a highlight on screen only, or nothing (#972). */
export const changeMarkingEn = {
  'changemark.title': 'Show changes as',
  'changemark.clouds': 'Revision clouds',
  'changemark.highlight': 'Highlight on screen only',
  'changemark.none': 'Nothing',
  'changemark.note': 'The highlight is red and is drawn in the app only. It is never in a PDF, SVG or DXF.',
  'changemark.changes': 'Changes',
  'changemark.show': 'Show',
  'changemark.hide': 'Hide',
  'changemark.clear': 'Clear',
  'changemark.count': 'Changed elements highlighted: {count}',
  'changemark.empty': 'No changes are highlighted.',
  'changemark.msg.highlighted': 'Changed elements highlighted in red on screen: {count}. They are not printed. WHATCHANGED HIDE hides them, WHATCHANGED CLEAR removes them.',
  'changemark.msg.shown': 'The changes are shown in red again.',
  'changemark.msg.hidden': 'The changes are hidden. WHATCHANGED SHOW shows them again.',
  'changemark.msg.noneHighlighted': 'No changes are highlighted. WHATCHANGED HIGHLIGHT compares and highlights them.',
  'changemark.msg.marksOff': 'The changes are not marked: this project is set to show nothing. WHATCHANGED CLOUDS or WHATCHANGED HIGHLIGHT marks them.',
} as const satisfies Record<string, TranslationValue>;
