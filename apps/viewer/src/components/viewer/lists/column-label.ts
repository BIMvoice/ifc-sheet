/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The name a list column is shown by. A column of the picker is stored with its English name; here it is shown in the language of
 * the app. Names the IFC gives (Name, ObjectType, a property, a quantity) and names a person typed are shown as they are.
 */

import type { ColumnDefinition } from '@ifc-lite/lists';
import type { TranslationKey, UseTranslationResult } from '@/i18n';

const SPATIAL: Readonly<Record<string, TranslationKey>> = {
  Container: 'lists.builder.spatial.container', Storey: 'lists.builder.spatial.storey', Building: 'lists.builder.spatial.building',
  Site: 'lists.builder.spatial.site', Project: 'lists.builder.spatial.project',
};
const ZONE = 'Zone: ';
const ZONE_VOLUME = 'Zone volume: ';

export function listColumnLabel(col: Pick<ColumnDefinition, 'source' | 'propertyName' | 'label'>, t: UseTranslationResult['t']): string {
  const label = col.label ?? col.propertyName;
  if (col.source === 'geometry' && label === `World ${col.propertyName}`) return t('lists.column.world', { axis: col.propertyName });
  if (col.source === 'zone' && label.startsWith(ZONE)) return t('lists.column.zone', { name: label.slice(ZONE.length) });
  if (col.source === 'zone' && label.startsWith(ZONE_VOLUME)) return t('lists.column.zoneVolume', { name: label.slice(ZONE_VOLUME.length) });
  if (label !== col.propertyName) return label;
  switch (col.source) {
    case 'attribute': return label === 'Class' ? t('lists.column.class') : label === 'Type' ? t('lists.column.type') : label;
    case 'spatial': return SPATIAL[label] ? t(SPATIAL[label]) : label;
    case 'material': return label === 'Material' ? t('lists.builder.source.material') : label;
    case 'classification': return label === 'Classification' ? t('lists.builder.source.classification') : label;
    case 'model': return label === 'Model' ? t('lists.builder.source.model') : label;
    default: return label;
  }
}
