/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { readSheetStatus } from '@bimvoice/ifcsheet';
import { optionalField } from './define';

/** The status every sheet prints beside its title block (`sheet-status.ts` in the engine): absent when none is set, so a project without one saves as before. Undo takes back a change of it. */
export const sheetStatusField = {
  ...optionalField('sheetStatus', (raw) => {
    const sheetStatus = readSheetStatus(raw.sheetStatus);
    return sheetStatus ? { sheetStatus } : {};
  }),
  heldByUndo: true,
} as const;

/** Registered by this file (`./registered.ts`): found there, not listed. */
export const registeredFields = [sheetStatusField] as const;
declare module './registered' {
  interface RegisteredFieldKeys {
    sheetStatus: true;
  }
}
