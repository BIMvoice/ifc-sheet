/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { IfcDataStore } from '@ifc-lite/parser';
import { fileDamageOf } from '@bimvoice/ifcsheet';
import { toast } from '@/components/ui/toast';
import { resolve } from '@/i18n/registry';

/**
 * Says that a file which opened is cut off or damaged, so what is drawn from it may be incomplete. The notice stays until the
 * user puts it away, or until a file of the same name opens whole (the one exported again).
 */
export function noticeDamagedFile(name: string, dataStore: IfcDataStore | null): void {
  const key = `damaged-file:${name}`;
  const damage = dataStore ? fileDamageOf(dataStore) : undefined;
  if (damage) toast.error(resolve(damage === 'cut-off' ? 'fileLoad.toast.cutOff' : 'fileLoad.toast.damaged', { name }), key);
  else toast.dismissKey(key);
}
