/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The dimensions a project came with when it kept no model state: nobody knows which model they were measured on. An earlier version
 * of the app could carry old figures over to a newer model, and the project then refers to that model. Until they are measured, the
 * model in front must not be recorded as the one they were measured on (`whatchanged/reference.ts`): saved once, a wrong record
 * reads like a right one.
 */

import type { ProjectDocument } from './types';

type Drafts = ProjectDocument['drafts'];

let unvouched: ReadonlySet<string> = new Set();

/** Called for every project put in front from a file, an autosave or an earlier project (`loadProjectDocument`). */
export function noteDimensionsCameWith(doc: Pick<ProjectDocument, 'drafts' | 'modelState'>): void {
  unvouched = new Set(doc.modelState ? [] : doc.drafts.filter((d) => d.shape.type === 'dimension').map((d) => d.id));
}

/** Whether one of them is on a drawing still. One placed since is not among them. */
export const holdsUnvouchedDimensions = (drafts: Drafts): boolean => unvouched.size > 0 && drafts.some((d) => unvouched.has(d.id));

/** They were measured on the model in front, but for those on the views `unread`. One that was replaced stays noted: an undo brings it back. */
export function noteDimensionsMeasured(drafts: Drafts, unread: ReadonlySet<string>): void {
  const measured = new Set(drafts.filter((d) => !unread.has(d.viewId)).map((d) => d.id));
  unvouched = new Set([...unvouched].filter((id) => !measured.has(id)));
}
