/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for `view-containers.en.ts`. Term choices: `../ro-glossary.md`. */
export const viewContainersRo = {
  'wall.containers.title': 'Structura spațială',
  'wall.containers.summaryAll': 'Se desenează tot',
  'wall.containers.summaryOnly': { one: 'Se desenează doar un container', few: 'Se desenează doar {count} containere', other: 'Se desenează doar {count} de containere' },
  'wall.containers.summaryHidden': { one: 'Un container este lăsat deoparte', few: '{count} containere sunt lăsate deoparte', other: '{count} de containere sunt lăsate deoparte' },
  'wall.containers.hint': 'Bifați containerele pe care le arată acest desen. Un container arată ce conține, ce e în containerele sale copil, precum și părțile și umplerile elementelor sale.',
  'wall.containers.tree': 'Containerele spațiale ale modelului',
  'wall.containers.show': 'Arată {name} în acest desen',
  'wall.containers.only': 'Doar acesta',
  'wall.containers.onlyLabel': 'Desenează doar {name} în acest desen',
  'wall.containers.newDrawing': 'Desen nou din acest container',
  'wall.containers.newDrawingLabel': 'Desen nou din {name}',
  'wall.containers.placed': 'Pus pe această planșă: {name}. Desenul lui e limitat la acel container.',
  'wall.containers.showAll': 'Arată tot',
  'wall.containers.none': 'Modelul nu are containere spațiale din care să alegeți.',
  'wall.containers.missing': 'Nu mai sunt în model',
  'wall.containers.missingHint': 'Modelul nu mai are aceste containere. Ce spune desenul despre ele se păstrează, în caz că un model mai nou le readuce; până atunci desenul poate să nu arate nimic.',
  'wall.containers.forget': 'Uită',
  'wall.containers.forgetLabel': 'Uită ce spune acest desen despre {id}',
  'drafting.cmd.container': 'CONTAINER',
  'drafting.prompt.container': 'Alegeți un element: desenul arată doar containerul în care se află (Enter pentru a ieși)',
  'drafting.msg.containerDone': 'Desenul arată doar {name}.',
  'drafting.msg.containerNone': 'Elementul acesta nu e în niciun container spațial.',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
