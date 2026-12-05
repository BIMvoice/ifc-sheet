/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * `ifcsheet check-drawings --fix` (#994): the safe fixes written into the project file. Only the shape field a fix changed is touched
 * (a dimension's `textAt` dropped, a text's `p` moved); everything else in the file stays as it was, field by field.
 */

import type { DrawingFixChange } from './drawing-fix.js';

type Json = Record<string, unknown>;

/** `text` (a project file) with `changes` applied to its drafts, in the file's own indent. Throws, naming the draft, when one is not in the file. */
export function patchProjectDrafts(text: string, changes: readonly DrawingFixChange[]): string {
  const json = JSON.parse(text) as Json;
  const drafts = Array.isArray(json.drafts) ? (json.drafts as Json[]) : [];
  for (const c of changes) {
    const shape = drafts.find((d) => d.id === c.entity)?.shape as Json | undefined;
    if (!shape) throw new Error(`the draft ${c.entity} is not in the project file`);
    if ('p' in c.patch) shape.p = { ...(shape.p as Json), x: c.patch.p.x, y: c.patch.p.y };
    else delete shape.textAt;
  }
  const indent = /^\{\s*\n(\s+)"/.exec(text)?.[1];
  return `${JSON.stringify(json, null, indent)}${text.endsWith('\n') ? '\n' : ''}`;
}
