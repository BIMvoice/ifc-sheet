/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { ISO7200_CAPTIONS_EN } from '@bimvoice/ifcsheet';
import type { TranslationValue } from '../types';

/** The ISO 7200:2004 title block: its field captions and the way to choose its layout. */
export const titleBlockIso7200En = {
  // The captions are the engine's (`title-block-iso7200.ts`): the layout is built there.
  ...ISO7200_CAPTIONS_EN,
  'tblayout.useIso7200': 'Use the ISO 7200 layout',
  'tblayout.iso7200Hint': 'The data fields of ISO 7200:2004 (SR EN ISO 7200, DIN EN ISO 7200) in the standard 180 mm width: owner and title, identification number, revision index, date of issue, sheet and number of sheets, language, paper size, approval and creator. The arrangement of the cells is ours, not the standard\'s figure. It replaces the layout shown now (undo brings it back) and stays editable; the readiness list names a mandatory field left empty.',
  'tblayout.iso7200Language': 'Captions in',
  'wall.tb.documentNumberHint': 'Empty: the project number and the sheet number',
  'wall.tb.documentTypeHint': 'Empty: the kind of drawing on the sheet (floor plan, elevation, section)',
  'wall.tb.documentStatusHint': 'Empty: the status on every sheet; without one, Released once issued, else In preparation',
} as const satisfies Record<string, TranslationValue>;
