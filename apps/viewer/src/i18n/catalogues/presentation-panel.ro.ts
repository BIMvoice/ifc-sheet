/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for the Presentation panel, the saved views of a collection. Term choices: `../ro-glossary.md`. */
export const presentationPanelRo = {
  'presentationPanel.activeBadge': 'Activă',
  'presentationPanel.addToBasketTitle': 'Adaugă contextul curent în colecție',
  'presentationPanel.clearActiveBasketTitle': 'Golește colecția activă',
  'presentationPanel.deleteViewTitle': 'Șterge vederea',
  'presentationPanel.emptyStripHint': 'Salvați aici vederi ale colecției. Apăsați pe un card ca să reveniți la vizibilitatea și la punctul de vedere salvate.',
  'presentationPanel.hideActiveBasketTitle': 'Ascunde colecția activă',
  'presentationPanel.inBasketCount': '{count} în colecție',
  'presentationPanel.objectsCount': { one: '{count} obiect', few: '{count} obiecte', other: '{count} de obiecte' },
  'presentationPanel.playAllTitle': 'Redă toate vederile salvate (Shift+clic pentru redare în buclă)',
  'presentationPanel.removeFromBasketTitle': 'Scoate contextul curent din colecție',
  'presentationPanel.renameViewTitle': 'Redenumește vederea',
  'presentationPanel.saveCurrentViewTitle': 'Salvează colecția curentă ca vedere de prezentare',
  'presentationPanel.scrollLeftTitle': 'Derulează la stânga',
  'presentationPanel.scrollRightTitle': 'Derulează la dreapta',
  'presentationPanel.setFromContextTitle': 'Definește colecția din contextul curent',
  'presentationPanel.setTransitionTitle': 'Stabilește durata tranziției',
  'presentationPanel.showActiveBasketTitle': 'Arată colecția activă',
  'presentationPanel.stopPlaybackTitle': 'Oprește redarea',
  'presentationPanel.transitionDurationPrompt': 'Durata tranziției în secunde (opțional). Lăsați gol pentru tranziția lină implicită.',
  'presentationPanel.transitionSuffix': ' · {duration} s',
  'presentationPanel.viewsCount': { one: '{count} vedere', few: '{count} vederi', other: '{count} de vederi' },
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
