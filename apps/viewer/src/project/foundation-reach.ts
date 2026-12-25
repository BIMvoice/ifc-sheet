/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The app's half of foundations on the lowest plan (#1031): the plans of the lowest level see down to the footings
 * and the entrance steps below its floor, by the engine's rule (`foundationReach` in `@bimvoice/ifcsheet`), so the Wall's set and
 * `ifcsheet build` give a plan the same depth.
 */

import type { MeshData } from '@ifc-lite/geometry';
import { foundationBottomOf, foundationReach, stairRangesOf } from '@bimvoice/ifcsheet';
import { buildingFraming } from './model-rooms';
import { updateProjectView, useProjectStore } from './project-store';

/**
 * Give every storey plan of the lowest level the depth that reaches the foundations; a depth already set stays. The
 * foundations are read over the meshes the set's extent is framed on (`buildingFraming`: the building's elements of
 * the visible models, without the small far-away ones the framing leaves out), as the engine's `openModel` reads
 * them, so a stray footing far from the building, or one outside it, decides no depth. A model whose building cannot
 * be told (no storey element has geometry) gets none.
 */
export function ensureFoundationReach(meshes: MeshData[] | null): void {
  const { views, levels, includeFarElements } = useProjectStore.getState();
  const { framed } = buildingFraming(levels, meshes, includeFarElements === true);
  for (const reach of foundationReach(views, levels, foundationBottomOf(framed), stairRangesOf(framed))) updateProjectView(reach.viewId, { viewDepth: reach.viewDepth });
}
