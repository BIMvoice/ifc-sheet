/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for `ifcsheet-tour-invite.en.ts`. */
export const ifcsheetTourInviteRo = {
  'ifcsheetTour.invite.prompt': 'Sunteți nou aici? Un tur de un minut vă arată drumul.',
  'ifcsheetTour.invite.start': 'Faceți turul (1 min)',
  'ifcsheetTour.invite.dismiss': 'Nu, mulțumesc, ascunde invitația la tur',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
