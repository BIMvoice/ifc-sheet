/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** What a reload offers after it: tag the new rooms, doors and windows (#991), and look again at values typed over a tag (#992). */
export const afterReloadEn = {
  'afterReload.room': { one: '{count} room', other: '{count} rooms' },
  'afterReload.door': { one: '{count} door', other: '{count} doors' },
  'afterReload.window': { one: '{count} window', other: '{count} windows' },
  'afterReload.offer': 'New in this version: {list}. Tag them on the drawings that already tag that kind?',
  'afterReload.tag': 'Tag them',
  'afterReload.working': 'Tagging the new elements…',
  'afterReload.done': 'Tagged {list}. One undo takes the tags back.',
  'afterReload.nothing': 'None of the new elements is in a drawing that tags its kind, so nothing was added.',
  'afterReload.failed': 'The new elements could not be tagged: {reason}',
  'afterReload.newTitle': 'New in this version',
  'afterReload.typedTitle': 'Typed over the model',
  'afterReload.typedIntro': 'These tags show text typed over the model, and the model now says something else.',
  'afterReload.typedRow': '{view}: typed {typed}, model now {model}',
  'afterReload.mark': 'Typed text differs from the model: typed {typed}, model now {model}',
  'afterReload.keep': 'Keep typed',
  'afterReload.useModel': 'Use model value',
  'afterReload.useModelAll': 'Use model value for all',
} as const satisfies Record<string, TranslationValue>;
