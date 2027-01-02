/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Whether a discipline plan would draw nothing, and why, asked before the plan is made: buildingSMART's sample house states
 * LoadBearing FALSE on every wall and slab, and its structural plan was a sheet with a title and no drawing, and no word about it.
 * The rule is the plan's own (`disciplineOmits`), so what is said and what is drawn cannot differ.
 */

import { disciplineOmits } from '@bimvoice/ifcsheet';
import { useViewerStore } from '@/store';
import { factsReader } from './discipline-facts';
import { disciplineViewFor, type DisciplineId } from './discipline-views';
import type { ProjectLevel, ProjectView } from './types';
import { silentWallsBear } from './wall-bearing';

/** `notBearing`: the storey has walls, slabs, columns or beams, and the model states none of them load-bearing. `none`: it has nothing of the kind. */
export type NothingToDraw = 'notBearing' | 'none';

/** Why a plan of `discipline` on `level` would be empty; null when it would draw something, or when no model is loaded to ask. */
export function nothingToDraw(discipline: DisciplineId, level: ProjectLevel, levels: readonly ProjectLevel[]): NothingToDraw | null {
  const ids = new Set<number>();
  for (const model of useViewerStore.getState().models.values()) {
    if (model.visible !== false) for (const mesh of model.geometryResult?.meshes ?? []) ids.add(mesh.expressId);
  }
  if (ids.size === 0) return null;
  const view = disciplineViewFor(discipline, level, []) as ProjectView;
  const factsAt = factsReader();
  const omits = disciplineOmits(view, levels, factsAt, silentWallsBear);
  if (!omits || [...ids].some((id) => !omits(id))) return null;
  // The same rule, were everything stated load-bearing: what it then keeps is there and left out for what the model says of it.
  const ifBearing = disciplineOmits(view, levels, (id) => { const facts = factsAt(id); return facts && { ...facts, loadBearing: true }; }, silentWallsBear);
  return ifBearing && [...ids].some((id) => !ifBearing(id)) ? 'notBearing' : 'none';
}
