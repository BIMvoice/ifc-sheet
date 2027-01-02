/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Why a discipline plan draws nothing, asked before the plan is made and of one a saved project holds: buildingSMART's sample house states LoadBearing FALSE on
 * every wall and slab, and its structural plan was a sheet with a title and no drawing, and no word about it. The engine answers
 * (`emptyDiscipline`), from the session's models, edits included.
 */

import { emptyDiscipline, type EmptyDiscipline } from '@bimvoice/ifcsheet';
import { useViewerStore } from '@/store';
import { factsReader } from './discipline-facts';
import { disciplineViewFor, type DisciplineId } from './discipline-views';
import type { ProjectLevel, ProjectView } from './types';
import { silentWallsBear } from './wall-bearing';

/** Why the discipline plan `view` draws nothing; null when the models have something for it, or when none is loaded to ask. */
export function whyBlank(view: ProjectView, levels: readonly ProjectLevel[]): EmptyDiscipline | null {
  const shown = [...useViewerStore.getState().models.values()].filter((m) => m.visible !== false);
  const ids = shown.flatMap((m) => (m.geometryResult?.meshes ?? []).map((mesh) => mesh.expressId));
  return emptyDiscipline(view, levels, ids, factsReader(), silentWallsBear);
}

/** The same of a plan of `discipline` on `level` not made yet. */
export const nothingToDraw = (discipline: DisciplineId, level: ProjectLevel, levels: readonly ProjectLevel[]): EmptyDiscipline | null =>
  whyBlank(disciplineViewFor(discipline, level, []) as ProjectView, levels);
