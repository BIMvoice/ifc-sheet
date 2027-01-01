/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** The columns a list offers that are not named by the IFC (`listColumnLabel`); those of the spatial structure are `lists.builder.spatial.*`. */
export const listColumnsEn = {
  'lists.column.class': 'Class',
  'lists.column.type': 'Type',
  'lists.column.world': 'World {axis}',
  'lists.column.zone': 'Zone: {name}',
  'lists.column.zoneVolume': 'Zone volume: {name}',
} as const satisfies Record<string, TranslationValue>;
