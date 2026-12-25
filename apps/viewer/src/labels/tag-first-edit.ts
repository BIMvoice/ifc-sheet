/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A tag saved as a leader takes the form its type asks for the first time it
 * is edited (#1028). A tag type may say its leader shows `never` or only when
 * the tag is `displaced`; a tag placed before the type said so is a leader,
 * which always draws its arrow. Opening the project leaves it as it was saved.
 * When the person edits that tag (moves it, drags a grip, rewrites it, changes
 * a property of it), the edit also makes it the text its type asks for, in the
 * same undo step, so one Undo gives back the leader exactly as it was. A tag
 * the edit does not touch stays as it is, and so does one the text form
 * cannot hold (a leader with an elbow, `leaderTagAsText`).
 */

import { withAnnotationScreenUp } from '@/drafting/annotation';
import type { DraftEntity } from '@/drafting/types';
import { paperUnitOf } from '@/project/drafting-standards';
import { useProjectStore } from '@/project/project-store';
import { viewScreenFrame } from '@/project/view-screen-up';
import { leaderTagAsText } from './tag-leader';

/**
 * `next`, the drafts an edit of `before` leaves, with each tag the edit changed and that is still drawn as a leader in
 * the text form its type's leader option asks for; `next` itself when there is none. A draft the edit added is as its
 * command made it, and one it left alone (the same object) is not looked at.
 */
export function withEditedTagsAsTheirType(before: readonly DraftEntity[], next: DraftEntity[]): DraftEntity[] {
  const candidates = next.filter((d) => d.shape.type === 'leader' && typeof d.params.tagOf === 'string' && typeof d.params.atype === 'string');
  if (candidates.length === 0) return next;
  const state = useProjectStore.getState();
  const types = state.annotationTypes ?? [];
  const was = new Map(before.map((d) => [d.id, d]));
  const converted = new Map<string, DraftEntity>();
  for (const d of candidates) {
    const old = was.get(d.id);
    if (!old || old === d) continue;
    const type = types.find((t) => t.id === d.params.atype);
    const mode = type?.tool === 'tag' ? type.tagLeader : undefined;
    if (!mode || mode === 'always') continue;
    // Measured in the tag's own view, as the sync that follows measures it, not the one the session is in.
    const frame = viewScreenFrame(d.viewId, state);
    const text = withAnnotationScreenUp(frame.up, () => leaderTagAsText(d, mode, paperUnitOf(d.viewId, state), frame.right), frame.right);
    if (text) converted.set(d.id, text);
  }
  return converted.size === 0 ? next : next.map((d) => converted.get(d.id) ?? d);
}
