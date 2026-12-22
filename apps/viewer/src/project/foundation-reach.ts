/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The app's half of the foundations a set shows, by the engine's rules, so the Wall's set and `ifcsheet build` agree: the
 * plans of the lowest level see down to the footings below its floor (`foundationReach` in `@bimvoice/ifcsheet`, #1031),
 * and a new set of a building with footings or piles draws a foundation plan (`startingFoundationPlan`).
 */

import type { MeshData } from '@ifc-lite/geometry';
import { foundationBottomOf, foundationReach, hasFootingsOrPiles, startingFoundationPlan } from '@bimvoice/ifcsheet';
import { buildingFraming } from './model-rooms';
import { addProjectView, updateProjectView, useProjectStore } from './project-store';

/**
 * Give every storey plan of the lowest level the depth that reaches the foundations; a depth already set stays. With
 * `plan` (a new set laid out by the automatic grouping, `ensureDrawingSet`), add the foundation plan on the lowest level
 * when the building has footings or piles and the project has none. The foundations are read over the meshes the set's
 * extent is framed on (`buildingFraming`: the building's elements of the visible models, without the small far-away ones
 * the framing leaves out), as the engine's `openModel` reads them, so a stray footing far from the building, or one
 * outside it, decides nothing. A model whose building cannot be told (no storey element has geometry) gets neither.
 * Returns how many views it added.
 */
export function ensureFoundations(meshes: MeshData[] | null, plan: boolean): number {
  const { views, levels, includeFarElements } = useProjectStore.getState();
  const { framed } = buildingFraming(levels, meshes, includeFarElements === true);
  for (const reach of foundationReach(views, levels, foundationBottomOf(framed))) updateProjectView(reach.viewId, { viewDepth: reach.viewDepth });
  const foundation = plan ? startingFoundationPlan(hasFootingsOrPiles(framed), useProjectStore.getState().views, levels) : null;
  if (!foundation) return 0;
  addProjectView(foundation);
  return 1;
}
