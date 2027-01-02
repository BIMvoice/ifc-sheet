/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for the automatic dimensions measured again (`renewed-dimensions.en.ts`). Term choices: `../ro-glossary.md`. */
export const renewedDimensionsRo = {
  'renewedDimensions.done': {
    one: 'O cotă automată nu mai corespundea modelului; măsurate acum pe el în locul ei: {added}, pe: {views}.',
    few: '{count} cote automate nu mai corespundeau modelului; măsurate acum pe el în locul lor: {added}, pe: {views}.',
    other: '{count} de cote automate nu mai corespundeau modelului; măsurate acum pe el în locul lor: {added}, pe: {views}.',
  },
  'renewedDimensions.unread': 'Desenul pentru {views} nu a venit, așa că cotele lui nu au fost verificate cu modelul nou. Rulați din nou WHATCHANGED când apare desenul.',
  'renewedDimensions.byHand': {
    one: 'O cotă desenată, mutată sau rescrisă de mână nu a fost verificată cu modelul nou, pe: {views}.',
    few: '{count} cote desenate, mutate sau rescrise de mână nu au fost verificate cu modelul nou, pe: {views}.',
    other: '{count} de cote desenate, mutate sau rescrise de mână nu au fost verificate cu modelul nou, pe: {views}.',
  },
  'renewedDimensions.noState': 'Proiectul nu a păstrat modelul pe care au fost măsurate cotele; au fost măsurate din nou pe acesta.',
  'renewedDimensions.opened': 'Proiectul a fost salvat pe altă versiune a modelului, așa că cotele au fost măsurate din nou.',
  'renewedDimensions.failed': 'Cotele nu au putut fi măsurate din nou pe acest model: {reason}',
  'renewedDimensions.measuring': 'Se măsoară cotele…',
  'renewedDimensions.show': 'Arată în {view} ({count})',
  'renewedDimensions.open': 'Vezi care',
  'renewedDimensions.unvouched': 'Proiectul nu spune pe ce model au fost măsurate cotele. Unele pot să nu corespundă cu acesta.',
  'renewedDimensions.again': 'Măsoară din nou',
  'renewedDimensions.allRight': 'Cotele corespund modelului.',
  'renewedDimensions.beforeIssue': {
    one: 'O cotă automată nu corespunde modelului, pe: {views}.',
    few: '{count} cote automate nu corespund modelului, pe: {views}.',
    other: '{count} de cote automate nu corespund modelului, pe: {views}.',
  },
  'renewedDimensions.asIs': 'Emite așa cum este',
  'renewedDimensions.looking': 'Se verifică cotele cu modelul…',
  'renewedDimensions.issuedUnread': 'Atenție: desenul pentru {views} nu a venit, așa că cotele lui nu au fost verificate cu modelul înainte de emitere.',
  'renewedDimensions.issuedAsIs': {
    one: 'Atenție: o cotă automată nu corespunde modelului și este emisă așa cum este, pe: {views}.',
    few: 'Atenție: {count} cote automate nu corespund modelului și sunt emise așa cum sunt, pe: {views}.',
    other: 'Atenție: {count} de cote automate nu corespund modelului și sunt emise așa cum sunt, pe: {views}.',
  },
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
