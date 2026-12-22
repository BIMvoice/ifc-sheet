/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { OpenedModel } from './model.js';

/**
 * The one rule for "this model can be drawn" (#604): it has an extent, the box the sheets are measured on. A set is
 * laid out only for such a model (`generateDefaultSet`), and the readiness report says so when it is not
 * (`readinessOfModel`), so `check` and `build` cannot disagree about it.
 */
export function hasDrawableGeometry(model: { extent: unknown }): boolean {
  return model.extent !== null && model.extent !== undefined;
}

/**
 * Why no drawing set can be laid out on a model that has no extent: the predicate of a sentence, so a caller puts the file or the
 * model in front of it. `ifcsheet build`, `check-drawings`, `drawingSetFromIfc` and the MCP tools all say it. A model can hold
 * geometry and still have no extent: the sheets are measured on what the building storeys hold.
 */
export function noDrawingSetReason(model: Pick<OpenedModel, 'storeys' | 'meshes' | 'geometryRead' | 'dataStore'>): string {
  if (!model.geometryRead) return 'was opened without its geometry, so no drawing set can be laid out on it.';
  if (model.meshes.length === 0) return 'has no geometry to lay a drawing set out on.';
  if (model.storeys.length > 0) return 'has nothing in its storeys to lay a drawing set out on.';
  const elements = new Set(model.meshes.map((mesh) => mesh.expressId));
  const counts = new Map<string, number>();
  for (const id of elements) {
    const type = model.dataStore.entities.getTypeName(id);
    counts.set(type, (counts.get(type) ?? 0) + 1);
  }
  // The most common first, equal counts by name, so the same model is always said the same way.
  const classes = [...counts].sort(([a, m], [b, n]) => n - m || a.localeCompare(b)).map(([type]) => type);
  const named = `${classes.slice(0, 3).join(', ')}${classes.length > 3 ? ', …' : ''}`;
  const none = elements.size === 1 ? "this model's one element with geometry is not in one" : `none of this model's ${elements.size} elements with geometry is in one`;
  return `has no building storeys: IfcSheet lays a drawing set out on a building's storeys, and ${none} (${named}).`;
}
