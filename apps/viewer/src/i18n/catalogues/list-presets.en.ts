/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** The lists the app brings along, offered as templates in the Lists panel (`useListPresets`). Worded as `LIST_PRESETS` in `@ifc-lite/lists`. */
export const listPresetsEn = {
  'lists.preset.wallSchedule.name': 'Wall Schedule',
  'lists.preset.wallSchedule.description': 'All walls with common properties and base quantities',
  'lists.preset.doorSchedule.name': 'Door Schedule',
  'lists.preset.doorSchedule.description': 'All doors with dimensions',
  'lists.preset.windowSchedule.name': 'Window Schedule',
  'lists.preset.windowSchedule.description': 'All windows with dimensions',
  'lists.preset.spaceAreas.name': 'Space Areas',
  'lists.preset.spaceAreas.description': 'All spaces with areas and volumes',
  'lists.preset.zonesSystems.name': 'Zones & Systems',
  'lists.preset.zonesSystems.description': 'All spatial zones, zones and systems with their names',
  'lists.preset.allElements.name': 'All Elements',
  'lists.preset.allElements.description': 'Overview of all building elements',
} as const satisfies Record<string, TranslationValue>;
