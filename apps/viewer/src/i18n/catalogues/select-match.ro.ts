/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for `select-match.en.ts` (#981, #982). The command names stay as typed. Term choices: `../ro-glossary.md`. */
export const selectMatchRo = {
  'drafting.cmd.selectSimilar': 'SELECTSIMILAR',
  'drafting.cmd.matchProp': 'MATCHPROP',
  'drafting.tool.selectSimilar': 'Selectează similare',
  'drafting.tool.matchProp': 'Potrivește proprietăți',
  'drafting.sel.similar': 'Selectează similare',
  'drafting.sel.match': 'Potrivește proprietăți',

  'drafting.prompt.similarPick': 'Faceți clic pe obiectul după care se caută cele asemănătoare:',
  'drafting.prompt.similar': 'Selectate: {count}. Faceți clic pe alt obiect ca să porniți de la el. KIND (1 = același fel și ce îl face, 0 = doar felul), LAYER, TEXT adaugă sau scot condiția; ALL numără și celelalte desene. Enter încheie:',
  'drafting.msg.similarSelected': 'Selectate asemănătoare: {count}',
  'drafting.msg.similarElsewhere': 'Asemănătoare pe celelalte desene: {count}. Selecția rămâne pe acest desen.',
  'drafting.msg.similarNoneElsewhere': 'Nimic asemănător pe celelalte desene.',

  'drafting.prompt.matchSource': 'Faceți clic pe obiectul de la care se copiază aspectul:',
  'drafting.prompt.matchTargets': 'Faceți clic pe obiecte, sau trageți o fereastră peste ele, ca să primească aspectul. Lângă fiecare cuvânt, 1 = se copiază, 0 = nu; scrieți-l ca să îl schimbați. SOURCE alege alt obiect. Esc încheie:',
  'drafting.msg.matched': 'Au primit aspectul: {count}',
  'drafting.msg.matchNone': 'Nimic de schimbat: obiectele arată deja la fel sau nu au nimic din părțile alese.',
  'drafting.msg.matchPartOn': '{part} se copiază',
  'drafting.msg.matchPartOff': '{part} nu se copiază',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
