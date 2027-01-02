/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationKey } from '../en';
import type { TranslationValue } from '../types';

/** Romanian for the pages a new document can start from and the fields of its texts. Term choices: `../ro-glossary.md`. */
export const documentStartRo = {
  'documentStart.untitled': 'Document fără titlu',
  'documentStart.newFrom': 'Document nou după un șablon',
  'documentStart.blank': 'Pagină goală',
  'documentStart.cover': 'Pagină de titlu',
  'documentStart.cover.project': 'Proiect: {project} · Model: {model} ({schema}) · Elemente: {elements}',
  'documentStart.cover.place': 'Terenul și clădirea',
  'documentStart.cover.placeLines': 'Teren: {site}\nClădire: {building}\nNiveluri: {storeys} · Pereți: {walls} · Uși: {doors} · Ferestre: {windows}',
  'documentStart.cover.types': 'Elemente după tip',
  'documentStart.cover.issued': 'Emis la {date}.',
  'documentStart.field.projectName': 'Numele proiectului',
  'documentStart.field.projectLongName': 'Numele complet al proiectului',
  'documentStart.field.projectDescription': 'Descrierea proiectului',
  'documentStart.field.siteName': 'Numele terenului',
  'documentStart.field.buildingName': 'Numele clădirii',
  'documentStart.field.firstStoreyName': 'Numele primului nivel',
  'documentStart.field.modelName': 'Numele fișierului modelului',
  'documentStart.field.schema': 'Schema IFC',
  'documentStart.field.elements': 'Numărul de elemente',
  'documentStart.field.walls': 'Numărul de pereți',
  'documentStart.field.spaces': 'Numărul de încăperi',
  'documentStart.field.today': 'Data de azi',
  'documentStart.field.storeyElevation': 'Cota nivelului „{name}”',
  'documentStart.field.selected': 'Elementul selectat · {field}',
} as const satisfies Partial<Record<TranslationKey, TranslationValue>>;
