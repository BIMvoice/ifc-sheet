/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Verificarea desenelor în aplicație (#994). Termeni: planșă (sheet), cotă (dimension), cartuș (title block), chenar (frame), ca în restul aplicației. */
export const drawingCheckRo = {
  'drawingCheck.section': 'Greșeli de desenare',
  'drawingCheck.run': 'Verifică desenele',
  'drawingCheck.busy': 'Se verifică…',
  'drawingCheck.progress.views': 'Se verifică… se desenează vederea {done} din {total}',
  'drawingCheck.progress.sheets': 'Se verifică… se așază planșa {done} din {total}',
  'drawingCheck.progress.faults': 'Se verifică… se citește planșa {done} din {total}',
  'drawingCheck.cancel': 'Oprește',
  'drawingCheck.stopped': 'Verificarea a fost oprită. Nu s-a schimbat nimic.',
  'drawingCheck.none': { one: 'Nicio greșeală de desenare pe {count} planșă.', few: 'Nicio greșeală de desenare pe {count} planșe.', other: 'Nicio greșeală de desenare pe {count} de planșe.' },
  'drawingCheck.count': { one: '{count} greșeală de desenare.', few: '{count} greșeli de desenare.', other: '{count} de greșeli de desenare.' },
  'drawingCheck.where': '{kind}, {x}, {y} mm',
  'drawingCheck.whereHint': 'Locul pe hârtie, în milimetri de la colțul din stânga sus',
  'drawingCheck.safe': 'corectare sigură',
  'drawingCheck.fix': { one: 'Corectează-o pe cea sigură', few: 'Corectează cele {count} sigure', other: 'Corectează cele {count} sigure' },
  'drawingCheck.fixHint': 'O cifră aflată departe de linia de cotă revine pe linie; un text aflat peste alt text se mută în cel mai apropiat loc liber. Fiecare corectare este desenată și verificată din nou, iar una care produce o greșeală nouă este retrasă. O singură anulare le retrage pe toate.',
  'drawingCheck.fixed': { one: '{count} corectare sigură aplicată. O singură anulare o retrage.', few: '{count} corectări sigure aplicate. O singură anulare le retrage.', other: '{count} de corectări sigure aplicate. O singură anulare le retrage.' },
  'drawingCheck.reverted': { one: '{count} corectare a fost retrasă: producea o greșeală nouă.', few: '{count} corectări au fost retrase: produceau o greșeală nouă.', other: '{count} de corectări au fost retrase: produceau o greșeală nouă.' },
  'drawingCheck.nothingFixed': 'Nicio corectare sigură nu a putut fi aplicată.',
  'drawingCheck.leftOut': 'Verificarea nu tipărește încă, deci nu a verificat: {list}',
  'drawingCheck.failed': 'Desenele nu au putut fi verificate: {reason}',
  'drawingCheck.refused.noModel': 'Deschideți mai întâi un model: verificarea desenează planșele din el.',
  'drawingCheck.refused.severalModels': 'Verificarea desenelor citește un singur model, iar acum sunt deschise mai multe.',
  'drawingCheck.refused.noSheets': 'Nu există nicio planșă de verificat sau modelul nu are geometrie de desenat.',
  'drawingCheck.refused.changed': 'Desenele s-au schimbat în timp ce corectările erau verificate, așa că nu s-a aplicat niciuna. Verificați din nou desenele.',
  'drawingCheck.kind.text-over-text': 'Text peste text',
  'drawingCheck.kind.text-over-dimension-line': 'Text peste o linie de cotă',
  'drawingCheck.kind.text-over-cut': 'Text peste un contur tăiat',
  'drawingCheck.kind.over-neighbour-drawing': 'Peste alt desen',
  'drawingCheck.kind.outside-frame': 'În afara chenarului',
  'drawingCheck.kind.over-title-block': 'Peste cartuș',
  'drawingCheck.kind.mark-without-figure': 'Semn fără cifra lui',
  'drawingCheck.kind.long-leader': 'Cifră departe de linia ei',
  'drawingCheck.kind.text-too-small': 'Text prea mic',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
