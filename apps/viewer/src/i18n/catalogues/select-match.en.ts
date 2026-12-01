/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** SELECTSIMILAR (#981) and MATCHPROP (#982): selecting what is like an object, and copying one object's look to others. */
export const selectMatchEn = {
  'drafting.cmd.selectSimilar': 'SELECTSIMILAR',
  'drafting.cmd.matchProp': 'MATCHPROP',
  'drafting.tool.selectSimilar': 'Select similar',
  'drafting.tool.matchProp': 'Match properties',
  'drafting.sel.similar': 'Select similar',
  'drafting.sel.match': 'Match properties',

  'drafting.prompt.similarPick': 'Click the object to find the ones like it:',
  'drafting.prompt.similar': 'Selected: {count}. Click another object to start from it. KIND (1 = the same kind and what makes it, 0 = the kind only), LAYER, TEXT add or drop that condition; ALL counts the other drawings. Enter ends:',
  'drafting.msg.similarSelected': 'Selected like it: {count}',
  'drafting.msg.similarElsewhere': 'Like it on the other drawings: {count}. The selection stays on this drawing.',
  'drafting.msg.similarNoneElsewhere': 'Nothing like it on the other drawings.',

  'drafting.prompt.matchSource': 'Click the object to copy the look from:',
  'drafting.prompt.matchTargets': 'Click objects, or drag a window over them, to give them its look. Beside each word, 1 = copied, 0 = not; type it to switch it. SOURCE picks another object. Esc ends:',
  'drafting.msg.matched': 'Took the look: {count}',
  'drafting.msg.matchNone': 'Nothing to change: those objects already look like it, or have nothing of the chosen parts.',
  'drafting.msg.matchPartOn': '{part} is copied',
  'drafting.msg.matchPartOff': '{part} is not copied',
} as const satisfies Record<string, TranslationValue>;
