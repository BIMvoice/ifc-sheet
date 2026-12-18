/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The step a one-action command (DIMALL, TAGALL, LEVELALL) shows before it places anything: what it would add is drawn faintly on
 * the drawing, and Enter, a click or Done places it all in one undo step; Esc places nothing ("A live preview before anything is
 * committed", docs/contributing/ux-principles.md). Run headless (annotate a set, MCP) the commands still place at once.
 */

import type { TranslationKey } from '@/i18n';
import { editDrafts } from '../draft-store';
import type { DraftEntity, EntityShape } from '../types';
import type { DraftCommand, DraftContext } from './types';

/** What a one-action command would do: the entities it adds, the drafts it moves, and what it says once it has. */
export interface PlannedPlacement {
  add: DraftEntity[];
  update?: ReadonlyMap<string, EntityShape>;
  messages: readonly { key: TranslationKey; params?: Record<string, string | number> }[];
}

/** Place `planned` in one undo step and say what it says. */
export function placePlanned(ctx: DraftContext, planned: PlannedPlacement): void {
  if (planned.add.length > 0) editDrafts({ add: planned.add, update: planned.update });
  for (const m of planned.messages) ctx.say(m.key, m.params);
}

/**
 * The preview step for `planned`: what it adds, and the drafts it moves at their new place, drawn faintly. Null when there is nothing to place, after saying why (the command then ends as it is named).
 */
export function placeAllStep(ctx: DraftContext, planned: PlannedPlacement): DraftCommand | null {
  if (planned.add.length === 0) {
    placePlanned(ctx, planned);
    return null;
  }
  // A draft the command moves (a tag DIMALL slides clear of its strings) shows faintly where it goes, under an id of its own.
  const byId = new Map(ctx.entities().map((e) => [e.id, e]));
  const moved = [...(planned.update ?? [])].flatMap(([id, shape]) => {
    const was = byId.get(id);
    return was ? [{ ...was, id: `${id}:moved`, shape }] : [];
  });
  const ghosts = [...planned.add, ...moved];
  const place = () => {
    placePlanned(ctx, planned);
    return 'done' as const;
  };
  return {
    prompt: () => ({ key: 'placeAll.prompt', params: { count: planned.add.length } }),
    input: () => 'point',
    basePoint: () => null,
    onPoint: place,
    onEnter: place,
    onDone: place,
    ghosts: () => ghosts,
  };
}
