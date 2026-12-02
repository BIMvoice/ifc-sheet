/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * MATCHPROP / MA (#982): pick the object to copy from (or start with one object selected), then click or window-select the objects
 * that take its look: layer, pen (colour, line type, weight), text style and height, dimension style, hatch pattern, scale, angle,
 * colour and opacity, leader end and tag frame, each only where the target's kind has it (`../match-properties.ts`). Words typed or
 * clicked (LAYER PEN TEXT DIM HATCH LEADER FRAME) switch a part off or on; the choice lasts for the session. One click or one
 * window is one undo step. SOURCE picks another source; Escape ends. Geometry, the words a text shows and what a tag refers to
 * are never changed.
 */

import { useProjectStore } from '@/project/project-store';
import { commitDrafts } from '../draft-store';
import { MATCH_PARTS, matchParts, matchTargets, toggleMatchPart, type MatchPart } from '../match-properties';
import type { DraftEntity } from '../types';
import type { DraftCommandDef } from './types';

/** The words that switch a part, in the order they are offered. */
const WORDS: Readonly<Record<string, MatchPart>> = { LAYER: 'layer', PEN: 'pen', TEXT: 'text', DIM: 'dimension', HATCH: 'hatch', LEADER: 'leader', FRAME: 'frame' };

export const matchPropCommand: DraftCommandDef = {
  id: 'matchprop',
  aliases: ['MATCHPROP', 'MA'],
  labelKey: 'drafting.cmd.matchProp',
  create(ctx) {
    const chosen = ctx.selection();
    const selected = ctx.entities().filter((e) => chosen.has(e.id));
    let source: DraftEntity | null = selected.length === 1 ? selected[0] : null;

    function take(targets: readonly DraftEntity[]): void {
      if (!source) return;
      const { draftLayers, lineTypes, drafts } = useProjectStore.getState();
      const changed = matchTargets(source, targets.filter((t) => t.id !== source?.id), matchParts(), { layers: draftLayers, lineTypes });
      if (changed.size === 0) {
        ctx.say('drafting.msg.matchNone');
        return;
      }
      // One undo step for the whole gesture, however many targets it took in.
      commitDrafts(drafts.map((d) => changed.get(d.id) ?? d));
      ctx.say('drafting.msg.matched', { count: changed.size });
    }

    return {
      prompt: () => (source
        ? { key: 'drafting.prompt.matchTargets', choices: Object.entries(WORDS).map(([value, part]) => ({ value, count: matchParts().has(part) ? 1 : 0 })) }
        : { key: 'drafting.prompt.matchSource' }),
      input: () => 'pick',
      basePoint: () => null,
      onPick(entity) {
        if (!source) {
          source = entity;
          return 'continue';
        }
        take([entity]);
        return 'continue';
      },
      onRegion(entities) {
        take(entities);
        return 'continue';
      },
      onKeyword(word) {
        if (word === 'SOURCE') {
          source = null;
          return 'continue';
        }
        const part = WORDS[word];
        if (!part || !MATCH_PARTS.includes(part)) return undefined;
        ctx.say(toggleMatchPart(part) ? 'drafting.msg.matchPartOn' : 'drafting.msg.matchPartOff', { part: word });
        return 'continue';
      },
      onEnter: () => 'done',
    };
  },
};

/** Found by `./registry.ts` (every `*.command.ts`), not listed there. */
export const draftCommands: readonly DraftCommandDef[] = [matchPropCommand];
