/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What the app, the command line and MCP each hand DIMALL for a detail: the crop, the kind of view it was cut from, and on a section
 * or elevation where the finished floors stand in the drawing's y. One function, so they read a detail alike.
 */

import type { Pt } from '../draft-types.js';
import type { DetailKind } from './detail-geom.js';
import type { DetailInputs } from './detail-plan.js';

/**
 * The detail's inputs. `elevations` are the finished floors' heights (world y, metres); `heightAt` gives the height (world y) at a point of the drawing (the
 * app's `levelAt`, the engine's `drawingToWorld`). A plan reads no floors.
 */
export function detailInputsOf(crop: { min: Pt; max: Pt }, kind: DetailKind, heightAt: ((p: Pt) => number) | undefined, elevations: readonly number[], frame?: { up: 1 | -1; right: 1 | -1 }): DetailInputs {
  const inputs: DetailInputs = { crop: { min: { ...crop.min }, max: { ...crop.max } }, kind, ...(frame ? { frame } : {}) };
  if (kind === 'plan' || !heightAt) return inputs;
  const [at0, at1] = [heightAt({ x: 0, y: 0 }), heightAt({ x: 0, y: 1 })];
  const slope = at1 - at0;
  // A drawing whose y does not run with the height (a plane turned about its normal) has no floors a sill can be measured from.
  if (Math.abs(Math.abs(slope) - 1) > 1e-6) return inputs;
  return { ...inputs, up: slope > 0 ? 1 : -1, floors: elevations.map((e) => (e - at0) / slope) };
}
