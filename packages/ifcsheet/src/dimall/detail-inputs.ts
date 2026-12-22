/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What the app, the command line and MCP each hand DIMALL for a detail: the crop, the kind of view it was cut from, and on a section
 * or elevation where the finished floors stand in the drawing's y. One function, so they read a detail alike.
 */

import type { ProjectLevel } from '../document.js';
import type { Pt } from '../draft-types.js';
import { levelFloorZ } from '../view-defaults.js';
import type { DetailKind } from './detail-geom.js';
import type { DetailInputs } from './detail-plan.js';

/**
 * The detail's inputs. `heightAt` gives the height of the model at a point of the drawing (the app's `levelAt`, the engine's
 * `levelHeightAt`); the finished floors are the `levels`' floors in that same frame (`levelFloorZ`), not their stated Elevations:
 * an Elevation is relative to its building, and a model far from the origin reads its heights far from 0. A plan reads no floors.
 */
export function detailInputsOf(
  crop: { min: Pt; max: Pt }, kind: DetailKind, heightAt: ((p: Pt) => number) | undefined, levels: readonly Pick<ProjectLevel, 'elevation' | 'floorY' | 'floorZ'>[], frame?: { up: 1 | -1; right: 1 | -1 },
): DetailInputs {
  const inputs: DetailInputs = { crop: { min: { ...crop.min }, max: { ...crop.max } }, kind, ...(frame ? { frame } : {}) };
  if (kind === 'plan' || !heightAt) return inputs;
  const [at0, at1] = [heightAt({ x: 0, y: 0 }), heightAt({ x: 0, y: 1 })];
  const slope = at1 - at0;
  // A drawing whose y does not run with the height (a plane turned about its normal) has no floors a sill can be measured from.
  if (Math.abs(Math.abs(slope) - 1) > 1e-6) return inputs;
  return { ...inputs, up: slope > 0 ? 1 : -1, floors: levels.map((l) => (levelFloorZ(l) - at0) / slope) };
}
