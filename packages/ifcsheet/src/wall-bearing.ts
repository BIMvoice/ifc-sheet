/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What the walls of a model say of LoadBearing. A structural plan draws the walls stated TRUE; most models state it on no wall at all,
 * and the plan then drew none and came out blank, or as a slab's outline. Where no wall is stated load-bearing, those that say nothing
 * are drawn (`discipline-rule.ts`) and "What is missing" says so (`structuralReadiness`). Counted over every model that is drawn
 * together: beside a structural model that states its walls, the architect's silent ones stay out.
 */

import { iterateEffectiveEntities } from '@ifc-lite/data';
import { loadBearingOf, type FactsSource } from './discipline-plan.js';
import type { ProjectView } from './document.js';
import type { WallBearing } from './readiness.js';

const WALLS = ['IFCWALL', 'IFCWALLSTANDARDCASE', 'IFCWALLELEMENTEDCASE'];

/** A model whose walls are counted: its store, the session's edits over it, and how an element of it is read. */
export interface WallSource {
  store: Parameters<typeof iterateEffectiveEntities>[0];
  overlay?: Parameters<typeof iterateEffectiveEntities>[1];
  element: FactsSource['element'];
}

/** What the walls of `models` say, counted together. */
export function wallBearingOf(models: Iterable<WallSource>): WallBearing {
  const out: WallBearing = { walls: 0, bearing: 0, silent: 0 };
  for (const { store, overlay, element } of models) {
    for (const { expressId } of iterateEffectiveEntities(store, overlay ?? null, WALLS)) {
      const wall = element(expressId);
      if (!wall) continue;
      const stated = loadBearingOf(wall);
      out.walls++;
      if (stated === true) out.bearing++;
      else if (stated === null) out.silent++;
    }
  }
  return out;
}

/** Whether any view is a structural plan: what the walls say matters to no other. */
export const hasStructuralPlan = (views: readonly ProjectView[] | undefined): boolean => (views ?? []).some((v) => v.kind === 'plan' && v.discipline === 'structural');
