/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What the app, the command line and MCP each hand DIMALL for a detail: the crop, the kind of view it was cut from, and on a section
 * or elevation where the finished floors stand in the drawing's y. One function, so they read a detail alike.
 */

import type { ProjectLevel } from '../document.js';
import type { Pt } from '../draft-types.js';
import { floorAboveDatum, projectDatum } from '../level-datum.js';
import type { DetailKind } from './detail-geom.js';
import type { DetailInputs } from './detail-plan.js';

/**
 * The detail's inputs. `heightAt` gives what a level mark reads at a point of the drawing, a height above the project's ±0.00 (the
 * app's `levelAt`, the engine's `levelMarkAt`); the finished floors are the `levels`' floors in that same frame (`floorAboveDatum`),
 * not their stated Elevations: an Elevation is relative to its building, and two buildings' floors of one Elevation stand at two
 * heights. A plan reads no floors.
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
  const datum = projectDatum(levels);
  return { ...inputs, up: slope > 0 ? 1 : -1, floors: levels.map((l) => (floorAboveDatum(l, datum) - at0) / slope) };
}

/** A whole section's inputs for DIMALL, the same way: its crop is the extent of the `lines` it draws; undefined when it draws none. */
export function sectionInputsOf(
  lines: readonly { a: Pt; b: Pt }[], heightAt: (p: Pt) => number, levels: Parameters<typeof detailInputsOf>[3], frame?: { up: 1 | -1; right: 1 | -1 },
): DetailInputs | undefined {
  if (lines.length === 0) return undefined;
  const min = { x: Infinity, y: Infinity }, max = { x: -Infinity, y: -Infinity };
  for (const l of lines) for (const p of [l.a, l.b]) {
    min.x = Math.min(min.x, p.x); min.y = Math.min(min.y, p.y);
    max.x = Math.max(max.x, p.x); max.y = Math.max(max.y, p.y);
  }
  return detailInputsOf({ min, max }, 'section', heightAt, levels, frame);
}
