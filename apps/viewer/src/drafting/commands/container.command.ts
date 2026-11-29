/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * CONTAINER (#933): click an element of the generated drawing and the drawing is limited to the spatial container it is in (the storey
 * of a wall, the space of a chair), as Bonsai's Alt+Click. The model is not edited; the view keeps the container's GlobalId in its
 * `containers`, so it holds when the drawing is rebuilt and when the IFC is reloaded. One undo step per click; Enter leaves.
 */

import { isolateViewContainer } from '@/project/view-container-actions';
import { containerOfGlobalId } from '@/project/view-containers';
import type { DraftCommandDef } from './types';

export const containerCommand: DraftCommandDef = {
  id: 'container',
  aliases: ['CONTAINER', 'ONLYIN'],
  labelKey: 'drafting.cmd.container',
  create(ctx) {
    return {
      prompt: () => ({ key: 'drafting.prompt.container' }),
      input: () => 'pick',
      basePoint: () => null,
      onPick: () => 'continue',
      onPickModelLine(line) {
        const container = containerOfGlobalId(line.globalId);
        if (!container) {
          ctx.say('drafting.msg.containerNone');
          return 'continue';
        }
        isolateViewContainer(ctx.viewId, container.globalId);
        ctx.say('drafting.msg.containerDone', { name: container.name });
        return 'continue';
      },
      onEnter: () => 'done',
    };
  },
};

/** Found by `./registry.ts` (every `*.command.ts`), not listed there. */
export const draftCommands: readonly DraftCommandDef[] = [containerCommand];
