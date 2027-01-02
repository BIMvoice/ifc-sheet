/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for the reports drafted with AI, in the Document panel and where one is asked for. Term choices: `../ro-glossary.md`. */
export const aiReportsRo = {
  'aiReports.analysisStale': 'Rezultatul este depășit: modelul s-a schimbat după rulare. Rulați din nou din panoul lui, apoi actualizați datele.',
  'aiReports.applyRefresh': 'Aplică actualizarea',
  'aiReports.blockOrigins': 'Blocuri de text: {generated} scrise de AI, {edited} editate de oameni.',
  'aiReports.cancelEdit': 'Anulează',
  'aiReports.cancelRefresh': 'Renunță la actualizare',
  'aiReports.claimEdited': 'Editată de dumneavoastră',
  'aiReports.claimText': 'Textul afirmației',
  'aiReports.claims': 'Afirmații verificate cu datele reținute',
  'aiReports.conflicts': 'Blocuri editate pe care le-ar schimba actualizarea',
  'aiReports.contradictedBlocks': { one: '{count} afirmație contrazice datele reținute. Editați-o sau eliminați-o înainte de salvare.', few: '{count} afirmații contrazic datele reținute. Editați-le sau eliminați-le înainte de salvare.', other: '{count} de afirmații contrazic datele reținute. Editați-le sau eliminați-le înainte de salvare.' },
  'aiReports.documentChanged': 'Documentul s-a schimbat cât timp actualizarea era deschisă. Actualizați din nou datele.',
  'aiReports.draftWithAi': 'Redactează raportul cu AI',
  'aiReports.editClaim': 'Editează afirmația',
  'aiReports.factLine': '{citation} {field}: afirmat {claimed}',
  'aiReports.language': 'Limba textului',
  'aiReports.languageHint': 'Textul raportului se cere în această limbă. Limba aplicației nu se schimbă.',
  'aiReports.languageMismatch': 'Răspunsul declară limba {declared}, nu {chosen}, cea aleasă. Redactați din nou sau alegeți acea limbă.',
  'aiReports.modelsChanged': 'Modelele încărcate diferă de cele pentru care a fost redactat raportul. Afirmațiile vor fi verificate din nou cu modelele încărcate.',
  'aiReports.noClaims': 'Răspunsul nu are afirmații structurate. S-au verificat numai trimiterile la rânduri; verificați fiecare afirmație.',
  'aiReports.noConflicts': 'Niciun bloc editat nu este afectat.',
  'aiReports.noNativeResult': 'Nu există niciun rezultat pentru această sursă. Rulați-o din panoul ei, apoi actualizați datele.',
  'aiReports.originEdited': 'Text AI editat',
  'aiReports.originGenerated': 'Scris de AI',
  'aiReports.refreshApplied': 'Datele au fost actualizate. Cele schimbate și cele lipsă sunt marcate în document.',
  'aiReports.refreshClaim': '{id}: {before} → {after}; schimbate {changed}, lipsă {missing}',
  'aiReports.refreshEvidence': 'Actualizează datele',
  'aiReports.refreshHint': 'Citește din nou sursa, verifică iar fiecare afirmație și rescrie textul AI neatins. Modificările dumneavoastră se păstrează, dacă nu alegeți altfel mai jos.',
  'aiReports.regeneratedText': 'Textul rescris',
  'aiReports.removeClaim': 'Elimină afirmația',
  'aiReports.removeEdit': 'Elimină acest bloc editat; actualizarea nu îl mai scrie',
  'aiReports.replaceEdit': 'Înlocuiește modificarea mea cu textul rescris',
  'aiReports.reportRecord': 'Raport AI · {language} · versiunea {revision} · date reținute la {capturedAt}',
  'aiReports.requestPrompt': 'Redactează textul unui raport pe baza acestor date, pentru verificarea coordonării, cu afirmații structurate. {instruction}',
  'aiReports.saveClaim': 'Folosește textul editat',
  'aiReports.sourceUnsupported': 'Această sursă de raport nu poate fi citită din nou aici.',
  'aiReports.statusContradicted': 'Contrazisă',
  'aiReports.statusSupported': 'Susținută de date',
  'aiReports.statusUnverifiable': 'Neverificabilă',
  'aiReports.unknownCitation': '{citation}: nu este în datele reținute',
  'aiReports.yourText': 'Textul dumneavoastră',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
