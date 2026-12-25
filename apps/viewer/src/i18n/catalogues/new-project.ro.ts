/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** Romanian for the New Project window. Term choices: `../ro-glossary.md`. */
import type { TranslationValue } from '../types';

export const newProjectRo = {
  'newProject.command': 'Proiect nou',
  'newProject.title': 'Proiect nou',
  'newProject.project': 'Proiect',
  'newProject.name': 'Nume',
  'newProject.description': 'Descriere',
  'newProject.author': 'Autor',
  'newProject.organization': 'Organizație',
  'newProject.site': 'Teren (IfcSite)',
  'newProject.address': 'Adresă',
  'newProject.latitude': 'Latitudine (°)',
  'newProject.longitude': 'Longitudine (°)',
  'newProject.siteElevation': 'Altitudine (m)',
  'newProject.building': 'Clădire (IfcBuilding)',
  'newProject.longName': 'Nume lung',
  'newProject.levels': 'Niveluri (IfcBuildingStorey)',
  'newProject.above': 'Niveluri supraterane',
  'newProject.below': 'Subsoluri',
  'newProject.floorHeight': 'Înălțimea nivelului (m)',
  'newProject.generate': 'Generează',
  'newProject.levelName': 'Numele nivelului',
  'newProject.levelElevation': 'Cota (m)',
  'newProject.removeLevel': 'Ștergeți nivelul',
  'newProject.addLevel': 'Adaugă un nivel',
  'newProject.newLevelName': 'Nivel nou',
  'newProject.units': 'Unitate de lungime',
  'newProject.metres': 'Metri',
  'newProject.millimetres': 'Milimetri',
  'newProject.schema': 'Schema IFC',
  'newProject.incomplete': 'Completați numele proiectului, al terenului și al clădirii și cel puțin un nivel (latitudine −90…90, longitudine −180…180).',
  'newProject.create': 'Creează proiectul',
  'newProject.created': 'Proiectul „{name}” a fost creat.',
  'newProject.failed': 'Proiectul nu a putut fi creat: {detail}',
} satisfies Record<string, TranslationValue>;
