/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What the walls of the loaded models say of LoadBearing, the session's edits included (`wall-bearing.ts` in the engine): a structural
 * plan asks it for a wall that says nothing, and "What is missing" says what came of it.
 */

import { wallBearingOf } from '@bimvoice/ifcsheet';
import type { WallBearing } from '@bimvoice/ifcsheet/readiness';
import { labelElementOf } from '@/labels/label-element';
import { useViewerStore } from '@/store';

/** Counted once per state of the models: every view drawn and every restyle asks. Held weakly by the models map, which a load or a close replaces. */
const held = new WeakMap<object, { version: number; edits: unknown; bearing: WallBearing }>();

export function loadedWallBearing(): WallBearing {
  const { models, mutationViews, mutationVersion } = useViewerStore.getState();
  const last = held.get(models);
  if (last && last.version === mutationVersion && last.edits === mutationViews) return last.bearing;
  const bearing = wallBearingOf([...models].flatMap(([modelId, { ifcDataStore: store }]) =>
    (store ? [{ store, overlay: mutationViews.get(modelId), element: (id: number) => labelElementOf(modelId, id) }] : [])));
  held.set(models, { version: mutationVersion, edits: mutationViews, bearing });
  return bearing;
}

/** Whether no wall of the loaded models is stated load-bearing. */
export const silentWallsBear = (): boolean => loadedWallBearing().bearing === 0;
