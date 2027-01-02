/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** The pages a new document can start from (`lib/document/presets.ts`) and the fields its texts can read. */
export const documentStartEn = {
  'documentStart.untitled': 'Untitled document',
  'documentStart.newFrom': 'New from preset',
  'documentStart.blank': 'Blank page',
  'documentStart.cover': 'Cover sheet',
  'documentStart.cover.project': 'Project {project} · Model {model} ({schema}) · {elements} elements',
  'documentStart.cover.place': 'Site and building',
  'documentStart.cover.placeLines': 'Site: {site}\nBuilding: {building}\nStoreys: {storeys} · Walls: {walls} · Doors: {doors} · Windows: {windows}',
  'documentStart.cover.types': 'Elements by type',
  'documentStart.cover.issued': 'Issued {date}.',
  'documentStart.field.projectName': 'Project name',
  'documentStart.field.projectLongName': 'Project long name',
  'documentStart.field.projectDescription': 'Project description',
  'documentStart.field.siteName': 'Site name',
  'documentStart.field.buildingName': 'Building name',
  'documentStart.field.firstStoreyName': 'First storey name',
  'documentStart.field.modelName': 'Model file name',
  'documentStart.field.schema': 'IFC schema',
  'documentStart.field.elements': 'Element count',
  'documentStart.field.walls': 'Number of walls',
  'documentStart.field.spaces': 'Number of spaces',
  'documentStart.field.today': 'Today\'s date',
  'documentStart.field.storeyElevation': 'Storey "{name}" elevation',
  'documentStart.field.selected': 'Selected element · {field}',
} as const satisfies Record<string, TranslationValue>;
