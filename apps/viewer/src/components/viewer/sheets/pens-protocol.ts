/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What the page and the pens worker say to each other (`pens-ahead.ts`, `pens.worker.ts`): a view's lines packed into typed
 * arrays one way, the merge's plan the other, both handed over rather than copied. Kept free of the rest of the engine so the
 * worker loads the merge's numeric core alone (`@bimvoice/ifcsheet/line-overlap-plan`).
 */

import { overlapPlan, type OverlapPlan, type PackedLines } from '@bimvoice/ifcsheet/line-overlap-plan';

export interface PensRequest { id: number; packed: PackedLines }
export type PensReply = { id: number; plan: OverlapPlan } | { id: number; error: string };

/** What the worker does with one request: the engine's own merge, as a reply. */
export function answerPensRequest(request: PensRequest): PensReply {
  try {
    return { id: request.id, plan: overlapPlan(request.packed) };
  } catch (err) {
    return { id: request.id, error: err instanceof Error ? err.message : String(err) };
  }
}

/** The worker as the client uses it; a test installs an in-process one. */
export interface PensWorker {
  postMessage(message: PensRequest, transfer: Transferable[]): void;
  onmessage: ((event: { data: PensReply }) => void) | null;
  onerror: ((event: { message?: string }) => void) | null;
  terminate(): void;
}
