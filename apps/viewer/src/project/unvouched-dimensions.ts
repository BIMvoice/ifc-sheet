/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The dimensions a project came with when it kept no model state: nobody knows which model they were measured on. An earlier version
 * of the app could carry old figures over to a newer model, and the project then refers to that model. Until they are measured, the
 * model in front must not be recorded as the one they were measured on (`whatchanged/reference.ts`): saved once, a wrong record
 * reads like a right one. A state that had to be recorded before they were (an issue, a new version loaded) says so itself
 * (`ModelSnapshot.unmeasured`), so the next session knows too.
 */

import type { ProjectDocument } from './types';

type Drafts = ProjectDocument['drafts'];

let unvouched: ReadonlySet<string> = new Set();
let arrivals = 0;

/** Called for every project put in front from a file, an autosave or an earlier project (`loadProjectDocument`). */
export function noteDimensionsCameWith(doc: Pick<ProjectDocument, 'drafts' | 'modelState'>): void {
  arrivals += 1;
  unvouched = new Set(doc.modelState && !doc.modelState.unmeasured ? [] : doc.drafts.filter((d) => d.shape.type === 'dimension').map((d) => d.id));
}

/** The model state the browser kept beside an autosave is put back after the project: unless it says otherwise, they were measured on it. */
export function noteStateRestored(state: NonNullable<ProjectDocument['modelState']>): void {
  if (!state.unmeasured) unvouched = new Set();
}

/** How many projects were put in front so far: what is said once for each is told apart by it. */
export const projectArrivals = (): number => arrivals;

/** Whether one of them is on a drawing still. One placed since is not among them. */
export const holdsUnvouchedDimensions = (drafts: Drafts): boolean => unvouched.size > 0 && drafts.some((d) => unvouched.has(d.id));

/** They were measured on the model in front, but for those on the views `unread`. One that was replaced stays noted: an undo brings it back. */
export function noteDimensionsMeasured(drafts: Drafts, unread: ReadonlySet<string>): void {
  const measured = new Set(drafts.filter((d) => !unread.has(d.viewId)).map((d) => d.id));
  unvouched = new Set([...unvouched].filter((id) => !measured.has(id)));
}
