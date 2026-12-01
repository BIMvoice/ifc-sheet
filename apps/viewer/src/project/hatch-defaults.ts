/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The project's own scale and angle per hatch pattern (#987): what a pattern takes when it is chosen, over the built-in ones. */

import { hatchKey, type HatchDefault, type HatchOverrides } from '@bimvoice/ifcsheet/hatch';
import { runAsOneUndoStep } from '@/drafting/draft-store';
import { useProjectStore } from './project-store';

export const hatchOverrides = (): HatchOverrides | undefined => useProjectStore.getState().hatchDefaults;

/** Make `value` what `pattern` takes in this project from now on; null goes back to the built-in one. One undo step. */
export function setHatchDefault(pattern: string, value: HatchDefault | null): void {
  const { [hatchKey(pattern)]: _had, ...rest } = hatchOverrides() ?? {};
  const next = value ? { ...rest, [hatchKey(pattern)]: { scale: value.scale, angle: value.angle } } : rest;
  runAsOneUndoStep(() => useProjectStore.setState({ hatchDefaults: Object.keys(next).length > 0 ? next : undefined, dirty: true }));
}
