/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for `offline.en.ts`. Term choices: `../ro-glossary.md`. */
export const offlineRo = {
  'offline.menu': 'Folosire fără internet…',
  'offline.title': 'Folosiți IfcSheet fără internet',
  'offline.what': 'IfcSheet este păstrat pe acest calculator și se deschide fără internet: deschideți un IFC de pe disc, desenați, adnotați, tipăriți în PDF și DXF, salvați și deschideți proiecte. Fișierele dumneavoastră nu fac parte din ce se păstrează: rămân unde sunt.',
  'offline.needs': 'Hărțile, fișierele din cloud, colaborarea în timp real, asistentul și compilarea scripturilor TypeScript au nevoie în continuare de internet.',
  'offline.install': 'Ca să îl aveți ca aplicație, cu fereastra ei, alegeți Instalare din bara de adrese sau din meniul browserului (în Safari: Fișier, Adaugă în Dock). Aplicația instalată pornește singură folosirea fără internet.',
  'offline.cost': 'Ocupă aproximativ {size} MB pe acest calculator, {download} MB de descărcat. Fiecare versiune nouă se descarcă atunci când aveți internet.',
  'offline.state.off': 'Folosirea fără internet este oprită în acest browser.',
  'offline.state.saving': 'IfcSheet se păstrează pe acest calculator…',
  'offline.state.progress': 'IfcSheet se păstrează pe acest calculator: {percent} %',
  'offline.state.ready': 'Gata: IfcSheet se deschide fără internet în acest browser.',
  'offline.state.failed': 'IfcSheet nu a putut fi păstrat pe acest calculator. Verificați conexiunea și spațiul liber, apoi încercați din nou.',
  'offline.state.unavailable': 'Acest browser sau această copie a IfcSheet nu oferă folosirea fără internet. Nici o fereastră privată nu o oferă neapărat.',
  'offline.enable': 'Folosește fără internet',
  'offline.disable': 'Oprește folosirea fără internet',
  'offline.retry': 'Încearcă din nou',
  'offline.close': 'Închide',
  'offline.update': 'O versiune nouă de IfcSheet este gata.',
  'offline.reload': 'Reîncarcă',
  'offline.partNeedsInternet': 'Această parte din IfcSheet are nevoie de internet.',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
