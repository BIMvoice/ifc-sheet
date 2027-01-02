/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Why a discipline plan would draw nothing, asked before the plan is made: buildingSMART's sample house states LoadBearing FALSE on
 * every wall and slab, and its structural plan was a sheet with a title and no drawing, and no word about it. The engine answers
 * (`emptyDiscipline`), from the session's models, edits included.
 */

import { emptyDiscipline, type EmptyDiscipline } from '@bimvoice/ifcsheet';
import { useViewerStore } from '@/store';
import { factsReader } from './discipline-facts';
import { disciplineViewFor, type DisciplineId } from './discipline-views';
import type { ProjectLevel, ProjectView } from './types';
import { silentWallsBear } from './wall-bearing';

/** Null when a plan of `discipline` on `level` would draw something, or when no model is loaded to ask. */
export function nothingToDraw(discipline: DisciplineId, level: ProjectLevel, levels: readonly ProjectLevel[]): EmptyDiscipline | null {
  const shown = [...useViewerStore.getState().models.values()].filter((m) => m.visible !== false);
  const ids = shown.flatMap((m) => (m.geometryResult?.meshes ?? []).map((mesh) => mesh.expressId));
  return emptyDiscipline(disciplineViewFor(discipline, level, []) as ProjectView, levels, ids, factsReader(), silentWallsBear);
}
