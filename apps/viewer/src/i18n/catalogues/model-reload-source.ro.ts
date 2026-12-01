/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** Romanian for why Reload the IFC model asks for the file again (`model-reload-source.en.ts`). Term choices: `../ro-glossary.md`. */
export const modelReloadSourceRo = {
  'modelReload.ask.unsupported': 'Acest browser nu lasă o pagină să citească din nou {file} fără să întrebe, așa că alegeți-l încă o dată.',
  'modelReload.ask.unknown': '{file} a fost deschis fără o legătură înapoi la el de pe disc, așa că alegeți-l o dată; după aceea un singur clic este de ajuns.',
  'modelReload.ask.denied': 'Accesul la {file} nu a fost dat, așa că nu poate fi citit din nou.',
  'modelReload.ask.gone': '{file} nu mai este unde era (mutat, redenumit sau șters), așa că alegeți-l din nou.',
  'modelReload.ask.unreadable': '{file} nu a putut fi citit din nou ({reason}), așa că alegeți-l din nou.',
  'modelReload.ask.choose': 'Alegeți fișierul',
  'modelReload.ask.otherTitle': 'Acest fișier este alt proiect',
  'modelReload.ask.otherProject': '{file} de pe disc este alt proiect decât cel încărcat, nu o versiune mai nouă a lui.',
  'modelReload.ask.loadAnyway': 'Încarcă-l oricum',
} as const satisfies Record<string, TranslationValue>;
