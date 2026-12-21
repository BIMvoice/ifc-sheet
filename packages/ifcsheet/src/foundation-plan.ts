/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Foundations on the lowest plan (#1031). A plan with no depth of its own sees down to its level's floor and no further
 * (`viewProjection`: its depth is its cut height, and the band is clipped there), so a strip or pad footing under the
 * lowest storey lay wholly outside the plan's range and no plan of the set drew it. A footing that stands on a storey of
 * its own (a foundation storey below ground) was drawn; one under the ground floor of a house without a basement was not.
 *
 * The rule: when the building has footings or piles that reach below the floor of its lowest plan, that plan sees down to
 * their underside. Nothing else about the plan changes, so the footings are drawn by the convention plans already have:
 * cut where the cut plane passes through one, solid where it is seen beside the slab, dashed where the slab hides it (the
 * hidden lines below the floor that `drawingWithoutLowerFloor` leaves out when the view asks). The reach is stored as the
 * plan's own `viewDepth`, the depth the plan's properties show and a person can change; a plan that has a depth of its own
 * keeps it. The engine's set (`default-set.ts`) and the app's (`ensureDrawingSet`) both ask here.
 */

import type { MeshData } from '@ifc-lite/geometry';
import type { PlanProjectView, ProjectLevel, ProjectView } from './document.js';
import { levelFloorY, resolvePlanLevel } from './view-defaults.js';

/** The classes that are foundations, upper-case: footings, piles and the IFC4.3 deep foundations. */
const FOUNDATION_CLASSES: ReadonlySet<string> = new Set(['IFCFOOTING', 'IFCPILE', 'IFCDEEPFOUNDATION', 'IFCCAISSONFOUNDATION']);

/** A footing whose underside is no further than this below the floor is on the floor, not below it, metres. */
const FOUNDATION_MIN_DROP_M = 0.01;

/**
 * How far past the foundations' underside the plan's range ends, metres. The underside is read off 32-bit mesh positions
 * (-0.8 m is stored as -0.80000001), so a range ending exactly on it would clip the footing a hair above its own bottom.
 */
const FOUNDATION_MARGIN_M = 0.01;

/**
 * The lowest point of the footings and piles among `meshes`, in the meshes' frame (Y up, metres); undefined when there
 * are none. The engine reads the building's meshes (`OpenedModel.buildingMeshes`), the app the loaded models'.
 */
export function foundationBottomOf(meshes: readonly Pick<MeshData, 'ifcType' | 'positions' | 'origin'>[] | null | undefined): number | undefined {
  let bottom = Infinity;
  for (const mesh of meshes ?? []) {
    if (!mesh.ifcType || !FOUNDATION_CLASSES.has(mesh.ifcType.toUpperCase())) continue;
    // world = origin + position: a mesh is in its element's own frame (`origin`), as `entity-bounds.ts` reads it.
    const oy = mesh.origin ? mesh.origin[1] : 0;
    for (let i = 1; i < mesh.positions.length; i += 3) {
      const y = mesh.positions[i] + oy;
      if (Number.isFinite(y) && y < bottom) bottom = y;
    }
  }
  return Number.isFinite(bottom) ? bottom : undefined;
}

/** The plan that sees down to the foundations, and the depth below its cut it sees them with, metres. */
export interface FoundationReach {
  viewId: string;
  viewDepth: number;
}

/** A plan of a storey as it is: not the site plan, a detail, a reflected ceiling plan or a discipline plan (which has its own depth). */
const isStoreyPlan = (v: ProjectView): v is PlanProjectView => v.kind === 'plan' && !v.site && !v.detail && !v.reflected && !v.discipline;

/**
 * The plan of `views` that should see down to `bottom` (`foundationBottomOf`), and how deep: the lowest storey plan, when
 * the foundations reach below its floor and it has no depth of its own. The depth is its cut height plus the drop from
 * its floor to the foundations' underside, to the centimetre, and `FOUNDATION_MARGIN_M` more, so the underside is inside
 * the range. `null` when there are no foundations, none below the lowest floor, or the plan decides its own depth.
 */
export function foundationReach(views: readonly ProjectView[], levels: readonly ProjectLevel[], bottom: number | undefined): FoundationReach | null {
  if (bottom === undefined || !Number.isFinite(bottom)) return null;
  const floorOf = (plan: PlanProjectView): number => levelFloorY(resolvePlanLevel(plan, levels) ?? plan.level);
  let lowest: PlanProjectView | null = null;
  for (const view of views) {
    if (isStoreyPlan(view) && (lowest === null || floorOf(view) < floorOf(lowest))) lowest = view;
  }
  // A plan that shows its cut only (a cut height of 0) projects nothing, and stays so.
  if (!lowest || lowest.viewDepth != null || !(lowest.cutHeight > 0)) return null;
  const drop = floorOf(lowest) - bottom;
  if (!(drop > FOUNDATION_MIN_DROP_M)) return null;
  // In whole centimetres, so the depth a person reads is 2.01 and not 2.0100000000000002.
  const margin = Math.round(FOUNDATION_MARGIN_M * 100);
  return { viewId: lowest.id, viewDepth: (Math.round((lowest.cutHeight + drop) * 100) + margin) / 100 };
}
