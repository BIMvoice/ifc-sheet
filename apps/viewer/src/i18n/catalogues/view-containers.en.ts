/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** A drawing limited to spatial containers (#933): the card's tree, "Only this", a new drawing from one container, the command. */
export const viewContainersEn = {
  'wall.containers.title': 'Spatial structure',
  'wall.containers.summaryAll': 'Everything is drawn',
  'wall.containers.summaryOnly': { one: 'Only one container is drawn', other: 'Only {count} containers are drawn' },
  'wall.containers.summaryHidden': { one: 'One container is left out', other: '{count} containers are left out' },
  'wall.containers.hint': 'Tick the containers this drawing shows. A container shows what is in it, in its child containers, and the parts and fillings of its elements.',
  'wall.containers.tree': 'Spatial containers of the model',
  'wall.containers.show': 'Show {name} in this drawing',
  'wall.containers.only': 'Only this',
  'wall.containers.onlyLabel': 'Draw only {name} in this drawing',
  'wall.containers.newDrawing': 'New drawing from this container',
  'wall.containers.newDrawingLabel': 'New drawing of {name}',
  'wall.containers.placed': 'Placed on this sheet: {name}. Its drawing is limited to that container.',
  'wall.containers.showAll': 'Show everything',
  'wall.containers.none': 'The model has no spatial containers to choose from.',
  'wall.containers.missing': 'No longer in the model',
  'wall.containers.missingHint': 'The model no longer has these containers. The drawing keeps what it says about them, in case a newer model brings them back; until then the drawing may show nothing.',
  'wall.containers.forget': 'Forget',
  'wall.containers.forgetLabel': 'Forget what this drawing says about {id}',
  'drafting.cmd.container': 'CONTAINER',
  'drafting.prompt.container': 'Pick an element: the drawing shows only the container it is in (Enter to leave)',
  'drafting.msg.containerDone': 'The drawing shows only {name}.',
  'drafting.msg.containerNone': 'That element is in no spatial container.',
} as const satisfies Record<string, TranslationValue>;
