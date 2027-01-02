/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { setPanel } from './wall-nav';

/** After a project file is opened: its dimensions are measured on the model in front when that is another version (`whatchanged/measure-again.ts`, loaded when it is needed). */
export async function measureOnThisModel(): Promise<void> {
  const { measureOpened } = await import('@/whatchanged/measure-again');
  measureOpened(() => setPanel('changed'));
}
