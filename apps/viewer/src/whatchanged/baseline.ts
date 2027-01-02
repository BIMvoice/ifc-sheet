/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The model state a new version is compared with, and what the last comparison found, for the
 * panel and the command line to share. The reference is the project's `modelState`: recorded the
 * first time the comparison runs on a project that has none, and replaced only when the user
 * takes the model as it is as the reference (ACCEPT, "Use as the reference").
 */

import { create } from 'zustand';
import type { NewElement } from './new-elements';
import type { RenewedDimensions } from './renew-dimensions';
import type { SheetChanges } from './report';

export interface WhatChangedResult {
  /** Elements of the model that changed, wherever they are drawn. */
  changed: number;
  sheets: SheetChanges[];
  /** Views cut along a plane that is not along an axis: their changes are not listed. */
  unread: number;
  /** Revision clouds drawn. */
  clouds: number;
  /** Annotations, in any view, whose element is no longer in the model (#922); absent: none. */
  lost?: number;
  /** Rooms, doors and windows the new model has and the reference did not (#991); absent: none. */
  added?: NewElement[];
  /** The GlobalIds of every element that changed, for the typed values the model now contradicts (#992); absent: none. */
  changedGuids?: string[];
  /** The automatic dimensions measured again on the new version, and the views whose drawing did not come; absent: none. */
  dimensions?: RenewedDimensions;
}

interface WhatChangedState {
  result: WhatChangedResult | null;
  /** The dimensions of a project continued without a model state to compare with (`continue-earlier.ts`): there is no `result` then. */
  continued: RenewedDimensions | null;
  /** Dimensions are being measured again, and it takes a while (`renew-dimensions.ts`). */
  measuring: boolean;
  running: boolean;
  /** The first thing the last run said: what it compared with, or why it did not. */
  message: string | null;
  /** The rooms, doors and windows the last reload brought, which the result offers to tag (#991). */
  fresh: NewElement[];
  /** The GlobalIds of the elements the last run highlights on screen (#972); not saved with the project. */
  highlightGuids: ReadonlySet<string>;
  /** Whether the highlight is shown: hiding keeps what it marks. */
  highlightShown: boolean;
}

export const useWhatChanged = create<WhatChangedState>()(() => ({ result: null, continued: null, measuring: false, running: false, message: null, fresh: [], highlightGuids: new Set<string>(), highlightShown: true }));

export const setResult = (result: WhatChangedResult | null): void => useWhatChanged.setState({ result, continued: null });
