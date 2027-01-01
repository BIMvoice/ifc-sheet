/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for where documents and reports are kept and their backup (`ContentStorageNotice`). Term choices: `../ro-glossary.md`. */
export const contentStorageRo = {
  'contentStorage.loading': 'Se încarcă conținutul salvat…',
  'contentStorage.saving': 'Se salvează modificările…',
  'contentStorage.saved': 'Modificările sunt salvate în acest browser.',
  'contentStorage.quota': 'Spațiul de stocare al browserului este plin. Modificările rămân în această filă. Descărcați o copie de siguranță sau eliberați spațiu, apoi încercați din nou.',
  'contentStorage.unavailable': 'Stocarea în browser nu este disponibilă. Țineți fila deschisă și descărcați o copie de siguranță înainte de a o închide.',
  'contentStorage.conflict': 'Altă filă a modificat sau a șters acest element. Descărcați ciorna sau salvați-o ca o copie nouă; o nouă încercare nu suprascrie cealaltă versiune.',
  'contentStorage.invalid': 'Acest conținut nu a putut fi salvat. Completați blocurile și câmpurile neterminate sau folosiți o copie nouă pentru dovezile modificate ale raportului.',
  'contentStorage.recovered': 'Unele intrări mai vechi nu au putut fi importate. Datele lor originale sunt păstrate în descărcarea pentru recuperare.',
  'contentStorage.controls': 'Stocare și copii de siguranță',
  'contentStorage.export': 'Descarcă o copie de siguranță a bibliotecii',
  'contentStorage.import': 'Importă o copie de siguranță a bibliotecii',
  'contentStorage.imported': 'Elemente importate: {count}. Elementele existente aflate în conflict au fost păstrate; versiunile importate sunt copii separate.',
  'contentStorage.refreshFailed': 'Importul a fost salvat, dar bibliotecile afișate nu s-au putut actualiza. Reîncărcați pagina ca să vedeți conținutul salvat.',
  'contentStorage.draftsPreserved': {
    one: 'A fost păstrată {count} ciornă incompletă ca date brute pentru recuperare. Descărcați originalele păstrate ca s-o verificați sau s-o recuperați; completați câmpurile neterminate înainte de a o adăuga într-o bibliotecă.',
    few: 'Au fost păstrate {count} ciorne incomplete ca date brute pentru recuperare. Descărcați originalele păstrate ca să le verificați sau să le recuperați; completați câmpurile neterminate înainte de a le adăuga într-o bibliotecă.',
    other: 'Au fost păstrate {count} de ciorne incomplete ca date brute pentru recuperare. Descărcați originalele păstrate ca să le verificați sau să le recuperați; completați câmpurile neterminate înainte de a le adăuga într-o bibliotecă.',
  },
  'contentStorage.draftsUnsaved': {
    one: '{count} ciornă incompletă rămâne doar în această filă. Folosiți „Reîncearcă toate bibliotecile” sau descărcați o copie de siguranță ori originalele păstrate înainte de a o închide.',
    few: '{count} ciorne incomplete rămân doar în această filă. Folosiți „Reîncearcă toate bibliotecile” sau descărcați o copie de siguranță ori originalele păstrate înainte de a o închide.',
    other: '{count} de ciorne incomplete rămân doar în această filă. Folosiți „Reîncearcă toate bibliotecile” sau descărcați o copie de siguranță ori originalele păstrate înainte de a o închide.',
  },
  'contentStorage.draftReadUnavailable': 'Ciornele arhivate nu au putut fi citite. Descărcarea conține bibliotecile și ciornele disponibile acum în această filă. Păstrați și copiile de siguranță mai vechi.',
  'contentStorage.importFailed': 'Copia de siguranță nu a fost salvată. Conținutul ei valid rămâne în această filă. Folosiți „Reîncearcă toate bibliotecile” ca să salvați tot importul sau descărcați o copie de siguranță înainte de a o închide.',
  'contentStorage.retryAll': 'Reîncearcă toate bibliotecile',
  'contentStorage.someUnsaved': 'O parte din conținut nu a putut fi salvată. Țineți fila deschisă și descărcați o copie de siguranță înainte de a o închide.',
  'contentStorage.recovery': 'Descarcă originalele păstrate',
  'contentStorage.cleanup': 'Elimină copiile vechi migrate',
  'contentStorage.restore': 'Reîncarcă versiunile salvate',
  'contentStorage.restoreConfirm': 'Descărcați mai întâi o copie de siguranță a ciornelor. Înlocuiți modificările nesalvate ale acestei biblioteci cu versiunile salvate în acest browser?',
  'contentStorage.cleanupConfirm': 'Închideți mai întâi celelalte file ale aplicației. Eliminați doar copiile vechi neschimbate care au fost păstrate în noua stocare?',
  'contentStorage.cleaned': 'Copiile vechi migrate și neschimbate au fost eliminate. Originalele păstrate rămân disponibile pentru recuperare.',
  'contentStorage.protect': 'Protejează stocarea din browser',
  'contentStorage.checkUsage': 'Verifică spațiul folosit',
  'contentStorage.unknown': 'necunoscut',
  'contentStorage.estimate': 'Bibliotecile din această filă: aproximativ {library} MiB. Stocarea acestui site: {usage} MiB din aproximativ {quota} MiB, inclusiv modelele păstrate și alte date ale site-ului.',
  'contentStorage.protected': 'Stocarea persistentă este activată. Păstrați copiile de siguranță exportate: ștergerea datelor site-ului șterge și conținutul din browser.',
  'contentStorage.notProtected': 'Browserul nu a acordat stocare persistentă. Salvarea funcționează în continuare; folosiți copii de siguranță exportate pentru lucrările importante.',
  'contentStorage.failed': 'Operația de stocare a eșuat: {message}',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
