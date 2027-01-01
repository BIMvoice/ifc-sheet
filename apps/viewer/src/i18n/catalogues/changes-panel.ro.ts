/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for the Changes panel, the list of recorded edits. Term choices: `../ro-glossary.md`. */
export const changesPanelRo = {
  'changesPanel.close': 'Închide Modificări',
  'changesPanel.empty': 'Nicio modificare înregistrată.',
  'changesPanel.entity': '{type} #{id}',
  'changesPanel.georeference': 'Georeferențiere',
  'changesPanel.jump': 'Mergi la {entity} în {model}',
  'changesPanel.modelMetadata': 'Metadatele modelului',
  'changesPanel.revert': 'Retrage',
  'changesPanel.revertPermission': 'Porniți modul de editare sau cereți drept de editare înainte de a retrage modificarea.',
  'changesPanel.revertSharedRoom': 'Ieșiți din sesiunea partajată înainte de a retrage o modificare. Sesiunea nu poate sincroniza încă retragerea.',
  'changesPanel.revertStale': 'Modificarea s-a schimbat între timp. Verificați lista actuală și încercați din nou.',
  'changesPanel.revertUnavailable': 'Modificarea nu poate fi retrasă în siguranță cât timp depind de ea modificări mai noi.',
  'changesPanel.revertUnsupported': 'Modificarea nu poate fi retrasă de aici. Folosiți Anulare când este pasul cel mai recent.',
  'changesPanel.rowCount': { one: '{count} modificare', few: '{count} modificări', other: '{count} de modificări' },
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
