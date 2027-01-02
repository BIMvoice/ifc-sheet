/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Before a set goes out: the dimensions a project came with and no model state (`project/unvouched-dimensions.ts`) are looked at on
 * the model in front. Issuing never changes a figure by itself: when some differ, the person says whether they are measured again or
 * go out as they are, and the issue records which.
 */

import type { ProjectIssue } from './types';
import { waitForDrawing } from '@/annotate-set/drawing-demand';
import { holdsUnvouchedDimensions } from '@/project/unvouched-dimensions';
import { useProjectStore } from '@/project/project-store';
import { measureAgain } from '@/whatchanged/measure-again';
import { projectOfLoadedModels } from '@/whatchanged/reference';
import { renewDimensions, type RenewedDimensions } from '@/whatchanged/renew-dimensions';

export type IssuedDimensions = NonNullable<ProjectIssue['dimensions']>;

export interface SettledDimensions {
  /** False when the person called the issue off. */
  go: boolean;
  dimensions?: IssuedDimensions;
  /** The views whose drawing did not come: nobody looked at their dimensions, and the issue says so. */
  unread: readonly string[];
}

/** What no longer matches the model in front, and the views that could not be looked at; null when there is nothing to look at or no model to look with. */
async function lookAtDimensions(signal?: AbortSignal): Promise<RenewedDimensions | null> {
  if (!holdsUnvouchedDimensions(useProjectStore.getState().drafts) || !projectOfLoadedModels()) return null;
  return renewDimensions(null, [], (view) => waitForDrawing(view.id, { ofLoadedModel: true, signal }), true);
}

/** Asks when some differ, and measures them when that is the answer. `signal` stops the looking and the asking: then nothing goes out. */
export async function settleDimensions(ask: (off: RenewedDimensions) => Promise<IssuedDimensions | null>, signal?: AbortSignal): Promise<SettledDimensions> {
  const off = await lookAtDimensions(signal);
  if (signal?.aborted) return { go: false, unread: [] };
  if (!off || off.removed === 0) return { go: true, unread: off?.unread ?? [] };
  const answer = await ask(off);
  if (answer === null || signal?.aborted) return { go: false, unread: [] };
  return { go: true, dimensions: answer, unread: answer === 'measuredAgain' ? (await measureAgain()).unread : off.unread };
}
