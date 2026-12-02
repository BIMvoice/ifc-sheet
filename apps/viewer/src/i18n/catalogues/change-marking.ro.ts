/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for `change-marking.en.ts`. The command words WHATCHANGED, HIGHLIGHT, CLOUDS, SHOW, HIDE and CLEAR stay as typed. */
export const changeMarkingRo = {
  'changemark.title': 'Arată modificările ca',
  'changemark.clouds': 'Nori de revizie',
  'changemark.highlight': 'Evidențiere doar pe ecran',
  'changemark.none': 'Nimic',
  'changemark.note': 'Evidențierea este roșie și apare doar în aplicație. Nu ajunge niciodată într-un PDF, SVG sau DXF.',
  'changemark.changes': 'Modificări',
  'changemark.show': 'Arată',
  'changemark.hide': 'Ascunde',
  'changemark.clear': 'Șterge',
  'changemark.count': 'Elemente modificate evidențiate: {count}',
  'changemark.empty': 'Nicio modificare nu este evidențiată.',
  'changemark.msg.highlighted': 'Elemente modificate evidențiate în roșu pe ecran: {count}. Nu se tipăresc. WHATCHANGED HIDE le ascunde, WHATCHANGED CLEAR le șterge.',
  'changemark.msg.shown': 'Modificările sunt din nou arătate în roșu.',
  'changemark.msg.hidden': 'Modificările sunt ascunse. WHATCHANGED SHOW le arată din nou.',
  'changemark.msg.noneHighlighted': 'Nicio modificare nu este evidențiată. WHATCHANGED HIGHLIGHT compară și le evidențiază.',
  'changemark.msg.marksOff': 'Modificările nu sunt marcate: proiectul este setat să nu arate nimic. WHATCHANGED CLOUDS sau WHATCHANGED HIGHLIGHT le marchează.',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
