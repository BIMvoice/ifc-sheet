/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** The status printed on every sheet (`SheetStatusField.tsx`). A chosen one is stored in the words shown here. */
export const sheetStatusEn = {
  'sheetStatus.label': 'Status on every sheet',
  'sheetStatus.none': 'None',
  'sheetStatus.preliminary': 'Preliminary',
  'sheetStatus.information': 'For information',
  'sheetStatus.approval': 'For approval',
  'sheetStatus.tender': 'For tender',
  'sheetStatus.notForConstruction': 'Not for construction',
  'sheetStatus.construction': 'For construction',
  'sheetStatus.asBuilt': 'As built',
  'sheetStatus.own': 'Other…',
  'sheetStatus.ownText': 'Status text',
  'sheetStatus.inList': 'Status',
  'sheetStatus.hint': 'Printed beside the title block, on screen and in every file, and on the PDF\'s drawing list. It stays until you change it.',
} as const satisfies Record<string, TranslationValue>;
