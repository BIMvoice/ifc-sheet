/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for the reviewed changes of a model and the button that exports it, both at the foot of the Changes panel. Term choices: `../ro-glossary.md`. */
export const modelChangesRo = {
  'modelChanges.commandLabel': 'Aplică modificările verificate',
  'modelChanges.title': 'Verificați modificările modelului',
  'modelChanges.rows': 'Modificări propuse',
  'modelChanges.counts': 'Gata: {ready} · de verificat: {conflict} · neschimbate sau nesuportate: {unchanged}',
  'modelChanges.status.ready': 'Gata de aplicat',
  'modelChanges.status.unchanged': 'Are deja valoarea',
  'modelChanges.status.conflict': 'Valoarea s-a schimbat',
  'modelChanges.status.missing': 'Element negăsit',
  'modelChanges.status.ambiguous': 'Element în mai multe modele',
  'modelChanges.status.denied': 'Nu se poate edita',
  'modelChanges.status.unsupported': 'Valoare nesuportată',
  'modelChanges.approveRow': 'Aplică {field} pe {element}',
  'modelChanges.absent': '(gol)',
  'modelChanges.removed': '(eliminat)',
  'modelChanges.expectedWas': 'Propunerea aștepta {value}; modelul s-a schimbat între timp.',
  'modelChanges.showElement': 'Arată elementul în model',
  'modelChanges.editModeRequired': 'Modificările se aplică cu uneltele obișnuite de editare, deci modul de editare trebuie să fie pornit.',
  'modelChanges.turnOnEditMode': 'Pornește modul de editare',
  'modelChanges.refused.stale': 'Modelul s-a schimbat în timpul verificării. Uitați-vă la stările actualizate și aplicați din nou.',
  'modelChanges.refused.nothing-approved': 'Alegeți cel puțin o modificare gata de aplicat.',
  'modelChanges.refused.refused': 'Modelul a refuzat modificările; nu s-a aplicat nimic.',
  'modelChanges.receiptDetail': 'Loturi de editare a modelului: {batches} · sărite: {skipped}. Apar la Modificări și se anulează cu Ctrl+Z.',
  'modelChanges.undo': 'Anulează aceste modificări',
  'modelChanges.undoRefused.stale': 'Aceste modificări nu mai sunt ultimele din istoric.',
  'modelChanges.undoRefused.newer-conflict': 'Editări mai noi au schimbat aceleași valori. Anulați-le mai întâi pe acelea.',
  'modelChanges.undoRefused.shared-room': 'Modificările dintr-o sesiune partajată le anulează autorul lor, din panoul Modificări.',
  'modelChanges.undoRefused.missing-view': 'Modelul nu mai este încărcat.',
  'modelChanges.undoRefused.unsupported': 'Această modificare nu se poate anula automat.',
  'modelChanges.undoRefused.not-in-history': 'Istoricul editărilor nu mai conține aceste modificări (de exemplu, după reîncărcarea paginii).',
  'modelChanges.undoRefused.already-undone': 'Aceste modificări au fost deja anulate.',
  'modelChanges.undoRefused.edit-mode': 'Porniți modul de editare ca să anulați.',
  'modelChanges.undoRefused.workflow-running': 'Așteptați să se termine fluxul de lucru care rulează.',
  'modelChanges.undoRefused.collab-role': 'Rolul dumneavoastră în sesiune nu permite editarea acestui model.',
  'modelChanges.undoRefused.model-unavailable': 'Modelul nu mai este încărcat.',
  'modelChanges.undoRefused.model-linked': 'Acesta este un model legat și nu poate fi editat.',
  'modelChanges.receiptsTitle': 'Modificări verificate',
  'modelChanges.receiptsEmpty': 'Niciun lot de modificări verificate.',
  'exportChangesButton.buttonLabel': 'Exportă IFC modificat…',
  'exportChangesButton.tooltipMulti': 'Exportă IFC modificat… pentru {models} modele (modificări: {count})',
  'modelChanges.apply': { one: 'Aplică {count} modificare', few: 'Aplică {count} modificări', other: 'Aplică {count} de modificări' },
  'modelChanges.receiptApplied': { one: '{count} modificare aplicată, ca un singur pas de anulare', few: '{count} modificări aplicate, ca un singur pas de anulare', other: '{count} de modificări aplicate, ca un singur pas de anulare' },
  'modelChanges.receiptUndone': { one: '{count} modificare anulată', few: '{count} modificări anulate', other: '{count} de modificări anulate' },
  'exportChangesButton.tooltipSingle': { one: 'Exportă IFC modificat… cu {count} modificare aplicată', few: 'Exportă IFC modificat… cu {count} modificări aplicate', other: 'Exportă IFC modificat… cu {count} de modificări aplicate' },
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
