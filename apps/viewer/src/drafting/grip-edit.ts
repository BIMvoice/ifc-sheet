/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A dragged or carried grip committed to the project: one undo step. A revision cloud with an outline (#974) swaps its
 * shape and the outline kept in its parameters together, so one undo puts both back; every other entity gets its new shape.
 */

import { editDrafts, replaceDraft } from './draft-store';
import { moveCloudGrip, moveGrip } from './grips';
import type { LevelResolver } from './level-mark';
import type { DraftEntity, Pt } from './types';

export function applyGripMove(entity: DraftEntity, key: string, to: Pt, resolveLevel?: LevelResolver): void {
  const cloud = moveCloudGrip(entity, key, to);
  if (cloud) replaceDraft({ ...entity, ...cloud });
  else editDrafts({ update: new Map([[entity.id, moveGrip(entity.shape, key, to, resolveLevel)]]) });
}
