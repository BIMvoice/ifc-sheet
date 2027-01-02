/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Before a set goes out: the dimensions a project came with and no model state (`project/unvouched-dimensions.ts`) are looked at on
 * the model in front. Issuing never changes a figure by itself: when some differ, the person says whether they are measured again or
 * go out as they are, and the issue records which.
 */

import type { ProjectIssue } from './types';
import { holdsUnvouchedDimensions } from '@/project/unvouched-dimensions';
import { useProjectStore } from '@/project/project-store';
import { measureAgain } from '@/whatchanged/measure-again';
import { projectOfLoadedModels } from '@/whatchanged/reference';
import { renewDimensions, type RenewedDimensions } from '@/whatchanged/renew-dimensions';

export type IssuedDimensions = NonNullable<ProjectIssue['dimensions']>;

/** What no longer matches the model in front; null when nothing does, when somebody measured them on it, or when it is not loaded. */
export async function dimensionsOffModel(): Promise<RenewedDimensions | null> {
  if (!holdsUnvouchedDimensions(useProjectStore.getState().drafts) || !projectOfLoadedModels()) return null;
  const found = await renewDimensions(null, [], undefined, true);
  return found.removed > 0 ? found : null;
}

/** Asks when some differ, and measures them when that is the answer. `go` is false when the person called the issue off. */
export async function settleDimensions(ask: (off: RenewedDimensions) => Promise<IssuedDimensions | null>): Promise<{ go: boolean; dimensions?: IssuedDimensions }> {
  const off = await dimensionsOffModel();
  if (!off) return { go: true };
  const answer = await ask(off);
  if (answer === null) return { go: false };
  if (answer === 'measuredAgain') await measureAgain();
  return { go: true, dimensions: answer };
}
