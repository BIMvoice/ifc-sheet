/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** What the headless sheets read of a parsed model for a view's style rules: an element's properties and the name of a material. */

import { propertySetsOf } from './joinery-schedule.js';
import type { OpenedModel } from './model.js';
import { elementProperties } from './view-style.js';

/** An element's properties as a preset's property rules read them (`view-style.ts`), from a model opened here: each element's sets read once, only when a view's rules ask. */
export function headlessPropertiesOf(dataStore: NonNullable<OpenedModel['dataStore']>): (expressId: number) => Record<string, Record<string, unknown>> {
  const props = new Map<number, Record<string, Record<string, unknown>>>();
  return (id) => {
    let p = props.get(id);
    if (!p) props.set(id, (p = elementProperties(propertySetsOf({ dataStore, view: null }, id))));
    return p;
  };
}

/** The name of the IfcMaterial `materialId` is (its first attribute), for a template's material rules (#31). */
export function headlessMaterialOf(dataStore: NonNullable<OpenedModel['dataStore']>): (entityId: number, materialId: number) => string | null {
  return (_entityId, materialId) => {
    const raw = dataStore.getEntity(materialId)?.attributes?.[0];
    return typeof raw === 'string' && raw.trim() ? raw : null;
  };
}
