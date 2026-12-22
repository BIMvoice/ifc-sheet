/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What a level mark reads in a given view: a plan's mark reads the elevation
 * of its storey, a section's or elevation's the height of its reference on the
 * view's plane, as a height of the model (`levelHeightAt`: the meshes of a model
 * far from the origin are moved down by their RTC offset's Z). One place, so the
 * drafting view that edits a mark and a sheet that prints it cannot disagree on
 * the number, and the engine's LEVELALL reads the same function.
 */

import type { SectionPlaneConfig } from '@ifc-lite/drawing-2d';
import type { RenderFrameInfo } from '@ifc-lite/geometry/world-frame';
import { levelHeightAt } from '@bimvoice/ifcsheet';
import { resolvePlanLevel } from '@/project/view-defaults';
import type { ProjectLevel, ProjectView } from '@/project/types';
import type { LevelResolver } from './level-mark';

/** The level a plan's mark names (by storey id or level name), else the plan's own. */
export function planLevelOf(view: ProjectView, levels: readonly ProjectLevel[], storey?: string): ProjectLevel | undefined {
  if (view.kind !== 'plan') return undefined;
  const own = resolvePlanLevel(view, levels) ?? view.level;
  // A name saved before the level was named with its building (`Parter`, now `Parter (Casa)`) is its storeys' own name.
  const named = storey ? levels.find((l) => l.storeyGlobalIds.includes(storey) || l.name === storey || l.storeyName === storey) : undefined;
  return named ?? own;
}

/** The reference a mark placed on `view` records for the level the plan reads. */
export function storeyOf(view: ProjectView, levels: readonly ProjectLevel[]): string | undefined {
  const level = planLevelOf(view, levels);
  return level?.storeyGlobalIds[0] ?? level?.name;
}

/**
 * How a reference is read in `view`; `plane` is the view's drawing plane (none: a section cannot resolve), `frame` the frame the
 * drawing's meshes are in (the runtime geometry's `coordinateInfo`; absent: a model near the origin).
 */
export function levelResolverFor(view: ProjectView, levels: readonly ProjectLevel[], plane: SectionPlaneConfig | undefined, frame?: RenderFrameInfo | null): LevelResolver {
  return (ref) => {
    if (view.kind === 'plan') return ref.storey === undefined ? null : planLevelOf(view, levels, ref.storey)?.elevation ?? null;
    return plane ? levelHeightAt(plane, ref.at, frame) : null;
  };
}
