/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Foundations on the lowest plan (#1031). A plan with no depth of its own sees down to its level's floor and no further
 * (`viewProjection`: its depth is its cut height, and the band is clipped there), so a strip or pad footing under the
 * lowest storey lay wholly outside the plan's range and no plan of the set drew it. A footing that stands on a storey of
 * its own (a foundation storey below ground) was drawn; one under the ground floor of a house without a basement was not.
 *
 * The rule: when the building has footings or piles that reach below the floor of its lowest level, every storey plan
 * of that level sees down to them. Nothing else about the plan changes, so the footings are drawn by the convention plans
 * already have: cut where the cut plane passes through one, solid where it is seen beside the slab, dashed where the slab
 * hides it (the hidden lines below the floor that `drawingWithoutLowerFloor` leaves out when the view asks). The reach is
 * stored as the plan's own `viewDepth`, the depth the plan's properties show and a person can change; a plan that has a
 * depth of its own keeps it. The engine's set (`default-set.ts`) and the app's (`ensureFoundationReach`) both ask here.
 *
 * How far down: to the underside of the footings (`IfcFooting`: strip and pad footings, footing beams, pile caps), and
 * for a pile or another deep foundation to its head, never its toe. A plan shows a pile where it meets the building; a
 * depth to the toe of a 20 m pile would be a 20 m depth, and would draw whatever else lies under the floor that far down.
 *
 * The steps up to an entrance lie below that floor too, outside it, and no plan of the set drew them: the ground floor of a
 * block showed the landing at its door and not the two steps to it. The lowest plans see down to them as they do to a footing
 * (`stairRangesOf`): to the underside of a stair or a ramp that ends at the lowest floor or under it.
 */

import type { MeshData } from '@ifc-lite/geometry';
import type { PlanProjectView, ProjectLevel, ProjectView } from './document.js';
import { levelFloorY, resolvePlanLevel, sameElevation } from './view-defaults.js';

/** Footings, upper-case: the plan sees down to their underside. A pile cap is one (`IfcFooting` with `PILE_CAP`). */
const FOOTING_CLASSES: ReadonlySet<string> = new Set(['IFCFOOTING']);

/** Piles and the IFC4.3 deep foundations, upper-case: the plan sees down to the head of each, not to its toe. */
const DEEP_FOUNDATION_CLASSES: ReadonlySet<string> = new Set(['IFCPILE', 'IFCDEEPFOUNDATION', 'IFCCAISSONFOUNDATION']);

/** A footing whose underside is no further than this below the floor is on the floor, not below it, metres. */
const FOUNDATION_MIN_DROP_M = 0.01;

/**
 * How far past the foundations' underside the plan's range ends, metres. The underside is read off 32-bit mesh positions
 * (-0.8 m is stored as -0.80000001), so a range ending exactly on it would clip the footing a hair above its own bottom.
 */
const FOUNDATION_MARGIN_M = 0.01;

/**
 * How far down the foundations among `meshes` take a plan, in the meshes' frame (Y up, metres): the lowest underside of
 * the footings, or the lowest head of a pile (the top of the whole pile, whatever meshes it is made of) when that is
 * lower still; undefined when there are none. Read over the meshes the set's extent is framed on (the building's,
 * without the small far-away ones the framing leaves out), so a stray footing far from the building decides no depth.
 */
export function foundationBottomOf(meshes: readonly Pick<MeshData, 'expressId' | 'ifcType' | 'positions' | 'origin'>[] | null | undefined): number | undefined {
  let bottom = Infinity;
  const heads = new Map<number, number>();
  for (const mesh of meshes ?? []) {
    const type = mesh.ifcType?.toUpperCase();
    const deep = type !== undefined && DEEP_FOUNDATION_CLASSES.has(type);
    if (!type || (!deep && !FOOTING_CLASSES.has(type))) continue;
    // world = origin + position: a mesh is in its element's own frame (`origin`), as `entity-bounds.ts` reads it.
    const oy = mesh.origin ? mesh.origin[1] : 0;
    let low = Infinity;
    let high = -Infinity;
    for (let i = 1; i < mesh.positions.length; i += 3) {
      const y = mesh.positions[i] + oy;
      if (!Number.isFinite(y)) continue;
      if (y < low) low = y;
      if (y > high) high = y;
    }
    if (deep) {
      if (Number.isFinite(high)) heads.set(mesh.expressId, Math.max(high, heads.get(mesh.expressId) ?? -Infinity));
    } else if (low < bottom) bottom = low;
  }
  for (const head of heads.values()) if (head < bottom) bottom = head;
  return Number.isFinite(bottom) ? bottom : undefined;
}

/** Stairs and ramps, upper-case, whole or by the flight. */
const STAIR_CLASSES: ReadonlySet<string> = new Set(['IFCSTAIR', 'IFCSTAIRFLIGHT', 'IFCRAMP', 'IFCRAMPFLIGHT']);

/** Steps that go further than this below the lowest floor (metres) lead down to something the model does not have, a cellar; they are not the way up from the ground. */
const STEPS_MAX_DROP_M = 2;

/** The heights an element stands between, metres. */
export interface HeightRange {
  bottom: number;
  top: number;
}

/** What each stair or ramp among `meshes` stands between, in the meshes' frame (Y up, metres), whatever meshes it is made of. Read over the meshes `foundationBottomOf` reads. */
export function stairRangesOf(meshes: readonly Pick<MeshData, 'expressId' | 'ifcType' | 'positions' | 'origin'>[] | null | undefined): HeightRange[] {
  const ranges = new Map<number, HeightRange>();
  for (const mesh of meshes ?? []) {
    if (!STAIR_CLASSES.has(mesh.ifcType?.toUpperCase() ?? '')) continue;
    const range = ranges.get(mesh.expressId) ?? { bottom: Infinity, top: -Infinity };
    const oy = mesh.origin ? mesh.origin[1] : 0;
    for (let i = 1; i < mesh.positions.length; i += 3) {
      const y = mesh.positions[i] + oy;
      if (!Number.isFinite(y)) continue;
      range.bottom = Math.min(range.bottom, y);
      range.top = Math.max(range.top, y);
    }
    ranges.set(mesh.expressId, range);
  }
  return [...ranges.values()].filter((r) => r.bottom <= r.top);
}

/** A plan that sees down to the foundations, and the depth below its cut it sees them with, metres. */
export interface FoundationReach {
  viewId: string;
  viewDepth: number;
}

/** A plan of a storey as it is: not the site plan, a detail, a reflected ceiling plan or a discipline plan (which has its own depth). */
const isStoreyPlan = (v: ProjectView): v is PlanProjectView => v.kind === 'plan' && !v.site && !v.detail && !v.reflected && !v.discipline;

/**
 * The plans of `views` that should see down to the `foundations` (`foundationBottomOf`) and to the steps outside among the `stairs`
 * (`stairRangesOf`), whichever lie lower, and how deep each: every storey plan on
 * the lowest level that has one (a second plan of the ground floor sees the footings as the first does), when the
 * foundations reach below its floor and it has no depth of its own. The depth is the plan's cut height plus the drop from
 * its floor to them, to the centimetre, and `FOUNDATION_MARGIN_M` more, so the underside is inside the range. Empty
 * when there is neither, none below the lowest floor, or every such plan decides its own depth.
 */
export function foundationReach(views: readonly ProjectView[], levels: readonly ProjectLevel[], foundations: number | undefined, stairs: readonly HeightRange[] = []): FoundationReach[] {
  const floorOf = (plan: PlanProjectView): number => levelFloorY(resolvePlanLevel(plan, levels) ?? plan.level);
  const plans = views.filter(isStoreyPlan);
  const lowest = Math.min(...plans.map(floorOf));
  // The steps outside end at the lowest floor or under it; a stair inside the building goes up from it.
  const steps = stairs.filter((r) => r.top <= lowest + FOUNDATION_MIN_DROP_M && lowest - r.bottom <= STEPS_MAX_DROP_M).map((r) => r.bottom);
  const bottom = Math.min(...(foundations === undefined ? [] : [foundations]), ...steps);
  if (!Number.isFinite(bottom)) return [];
  // In whole centimetres, so the depth a person reads is 2.01 and not 2.0100000000000002.
  const margin = Math.round(FOUNDATION_MARGIN_M * 100);
  const out: FoundationReach[] = [];
  for (const plan of plans) {
    // Plans within the tolerance that makes two storeys one level (`sameElevation`) are plans of the lowest level.
    if (!sameElevation(floorOf(plan), lowest)) continue;
    // A plan that shows its cut only (a cut height of 0) projects nothing, and stays so; one with a depth keeps it.
    if (plan.viewDepth != null || !(plan.cutHeight > 0)) continue;
    const drop = floorOf(plan) - bottom;
    if (!(drop > FOUNDATION_MIN_DROP_M)) continue;
    out.push({ viewId: plan.id, viewDepth: (Math.round((plan.cutHeight + drop) * 100) + margin) / 100 });
  }
  return out;
}
