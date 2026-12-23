/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { readSheetStatus } from '@bimvoice/ifcsheet';
import { runAsOneUndoStep } from '@/drafting/draft-store';
import { useProjectStore } from './project-store';

/** Print `status` on every sheet, or none when it is empty (stored as absent): one undo step. */
export function setSheetStatus(status: string): void {
  const sheetStatus = readSheetStatus(status);
  if (sheetStatus === useProjectStore.getState().sheetStatus) return;
  runAsOneUndoStep(() => useProjectStore.setState({ sheetStatus, dirty: true }));
}
