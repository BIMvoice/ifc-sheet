/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for `revision-clouds.en.ts`. The command name CLOUDS stays as typed. Term choices: `../ro-glossary.md`. */
export const revisionCloudsRo = {
  'revclouds.cmd': 'CLOUDS',
  'revclouds.title': 'Nori de revizie',
  'revclouds.where.all': 'toate desenele',
  'revclouds.where.here': 'acest desen',
  'revclouds.where.sheet': 'această planșă',
  'revclouds.hideSheet': 'Ascundeți norii acestei planșe',
  'revclouds.showSheet': 'Afișați norii acestei planșe',
  'revclouds.hideAll': 'Ascundeți norii tuturor desenelor',
  'revclouds.showAll': 'Afișați norii tuturor desenelor',
  'revclouds.hiddenNote': 'Norii ascunși nu se desenează, nu se aleg și nu se tipăresc, dar rămân în proiect. Norii desenați de mână pe aceleași desene se ascund odată cu ei.',
  'revclouds.byHand': 'Ștergeți și norii desenați de mână',
  'revclouds.deleteSheet': 'Ștergeți norii acestei planșe',
  'revclouds.deleteAll': 'Ștergeți norii tuturor desenelor',
  'revclouds.sure': {
    one: 'Ștergeți un nor din toate desenele, cu cel desenat de mână? Anularea îl readuce.',
    few: 'Ștergeți {count} nori din toate desenele, cu cei desenați de mână? Anularea îi readuce.',
    other: 'Ștergeți {count} de nori din toate desenele, cu cei desenați de mână? Anularea îi readuce.',
  },
  'revclouds.sure.yes': 'Ștergeți-i',
  'revclouds.sure.no': 'Păstrați-i',
  'revclouds.deleted': { one: 'Un nor șters.', few: '{count} nori șterși.', other: '{count} de nori șterși.' },
  'revclouds.none': 'Nu există nori de șters.',
  'revclouds.msg.line': '{text}',
  'revclouds.msg.hidden': 'Norii de revizie sunt ascunși în {where}.',
  'revclouds.msg.shown': 'Norii de revizie sunt afișați în {where}.',
  'revclouds.msg.deleted': { one: 'Un nor de revizie șters din {where}.', few: '{count} nori de revizie șterși din {where}.', other: '{count} de nori de revizie șterși din {where}.' },
  'revclouds.msg.none': 'Nu există nori de revizie de șters în {where}.',
  'revclouds.msg.confirm': {
    one: 'Se șterge un nor de revizie din toate desenele, cu cel desenat de mână. Tastați CLOUDS DELETE ALL HAND CONFIRM pentru a-l șterge; Anularea îl readuce.',
    few: 'Se șterg {count} nori de revizie din toate desenele, cu cei desenați de mână. Tastați CLOUDS DELETE ALL HAND CONFIRM pentru a-i șterge; Anularea îi readuce.',
    other: 'Se șterg {count} de nori de revizie din toate desenele, cu cei desenați de mână. Tastați CLOUDS DELETE ALL HAND CONFIRM pentru a-i șterge; Anularea îi readuce.',
  },
  'revclouds.msg.usage': 'CLOUDS acceptă HIDE, SHOW sau DELETE, apoi ALL pentru toate desenele (fără el, desenul sau planșa din față) și, pentru DELETE, HAND pentru norii desenați de mână. Nu „{arg}”.',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
