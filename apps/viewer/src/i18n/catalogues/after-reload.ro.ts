/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for what a reload offers after it (`after-reload.en.ts`). Term choices: `../ro-glossary.md`. */
export const afterReloadRo = {
  'afterReload.room': { one: '{count} cameră', few: '{count} camere', other: '{count} de camere' },
  'afterReload.door': { one: '{count} ușă', few: '{count} uși', other: '{count} de uși' },
  'afterReload.window': { one: '{count} fereastră', few: '{count} ferestre', other: '{count} de ferestre' },
  'afterReload.offer': 'Nou în această versiune: {list}. Le etichetați pe desenele care etichetează deja acest fel de elemente?',
  'afterReload.tag': 'Etichetează',
  'afterReload.working': 'Se etichetează elementele noi…',
  'afterReload.done': 'Etichetate: {list}. O singură anulare scoate etichetele.',
  'afterReload.nothing': 'Niciun element nou nu se află pe un desen care îi etichetează felul, deci nu s-a adăugat nimic.',
  'afterReload.failed': 'Elementele noi nu au putut fi etichetate: {reason}',
  'afterReload.newTitle': 'Nou în această versiune',
  'afterReload.typedTitle': 'Scris peste model',
  'afterReload.typedIntro': 'Aceste etichete arată un text scris peste model, iar modelul spune acum altceva.',
  'afterReload.typedRow': '{view}: scris {typed}, modelul spune acum {model}',
  'afterReload.mark': 'Textul scris diferă de model: scris {typed}, modelul spune acum {model}',
  'afterReload.keep': 'Păstrează textul scris',
  'afterReload.useModel': 'Folosește valoarea din model',
  'afterReload.useModelAll': 'Folosește valoarea din model peste tot',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
