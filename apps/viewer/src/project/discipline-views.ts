/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Discipline plans, the starters under "Add a drawing": a structural plan, a
 * foundation plan and a roof plan. Each is an ordinary plan view made with
 * its settings preset: a level, a cut height and view depth, graphics (the
 * view's own `graphics`: a preset and per-category pens) and `discipline`,
 * the element filter that decides WHICH elements the plan draws. The filter
 * and its selection rules by IFC class are the engine's (`discipline-rule.ts`
 * in `packages/ifcsheet`), so a set issued from the command line draws the
 * same plans; `discipline-facts.ts` reads what it asks off the loaded models.
 */

import { nameOf } from '@bimvoice/ifcsheet/names';
import type { CategoryGraphics, NewProjectView, ProjectLevel, ProjectView } from './types';
import { DEFAULT_PLAN_CUT_HEIGHT_M, freshProjectId, uniqueViewName } from './view-defaults';

import type { DisciplineId } from '@bimvoice/ifcsheet';

export type { DisciplineId } from '@bimvoice/ifcsheet';

// The ids and their check are the engine's, which reads a plan's discipline from a project file (`set-read.ts`), and so is the rule.
export { DISCIPLINE_IDS, isDisciplineId, disciplineKeeps, type DisciplineFacts as ElementFacts, type DisciplineModel } from '@bimvoice/ifcsheet';

type Categories = Record<string, CategoryGraphics>;

const hidden = (...ids: string[]): Categories => Object.fromEntries(ids.map((id) => [id, { visible: false }]));

interface DisciplinePreset {
  /** Cut height above the plan's level and view depth below the cut, metres. */
  cutHeight: number;
  viewDepth: number;
  /** The graphics preset and per-category pens. */
  presetId: string;
  categories: Categories;
}

/**
 * The roof plan's cut: above any roof, so nothing is cut and the plan looks
 * down on it. The depth reaches back down through the whole model.
 */
export const ROOF_CUT_HEIGHT_M = 100;

export const DISCIPLINES: Record<DisciplineId, DisciplinePreset> = {
  structural: {
    cutHeight: DEFAULT_PLAN_CUT_HEIGHT_M,
    viewDepth: DEFAULT_PLAN_CUT_HEIGHT_M,
    // Black, as the other plans print: the coloured structural preset stays a choice in the view's graphics.
    presetId: 'preset-monochrome',
    categories: {
      walls: { lineWeight: 'heavy' }, columns: { lineWeight: 'heavy' }, beams: { lineWeight: 'heavy' },
      slabs: { lineWeight: 'medium' }, other: { lineWeight: 'heavy' }, coverings: { lineWeight: 'heavy' }, foundation: { lineWeight: 'heavy' },
      ...hidden('doors', 'windows', 'stairs', 'railings', 'spaces', 'furniture', 'roofs'),
    },
  },
  foundation: {
    cutHeight: 1,
    viewDepth: 6,
    presetId: 'preset-monochrome',
    categories: {
      walls: { lineWeight: 'heavy' }, slabs: { lineWeight: 'medium' }, other: { lineWeight: 'heavy' }, coverings: { lineWeight: 'heavy' }, foundation: { lineWeight: 'heavy' },
      ...hidden('doors', 'windows', 'columns', 'beams', 'stairs', 'railings', 'spaces', 'furniture', 'roofs'),
    },
  },
  roof: {
    cutHeight: ROOF_CUT_HEIGHT_M,
    viewDepth: ROOF_CUT_HEIGHT_M,
    presetId: 'preset-monochrome',
    categories: {
      roofs: { lineWeight: 'heavy' }, slabs: { lineWeight: 'heavy' }, windows: { lineWeight: 'medium' },
      ...hidden('walls', 'doors', 'columns', 'beams', 'stairs', 'railings', 'spaces', 'furniture', 'coverings', 'foundation', 'other'),
    },
  },
};

/** The level a discipline plan sits on when it is not picked: the foundation plan on the lowest, the roof plan on the highest. */
export function defaultDisciplineLevel(discipline: DisciplineId, levels: readonly ProjectLevel[]): ProjectLevel | undefined {
  if (discipline === 'structural') return undefined;
  return [...levels].sort((a, b) => a.elevation - b.elevation)[discipline === 'foundation' ? 0 : levels.length - 1];
}

/** The plan view of `discipline` on `level`, set up as its starter and named in the project's language. */
export function disciplineViewFor(discipline: DisciplineId, level: ProjectLevel, views: readonly ProjectView[]): NewProjectView {
  const preset = DISCIPLINES[discipline];
  return {
    id: freshProjectId('view'),
    kind: 'plan',
    name: uniqueViewName(`${nameOf(`names.view.${discipline}` as const)} - ${level.name}`, views),
    level: { ...level, storeyGlobalIds: [...level.storeyGlobalIds] },
    cutHeight: preset.cutHeight,
    viewDepth: preset.viewDepth,
    discipline,
    // A new plan is drawn square to the building (`plan-orientation.ts` in the engine).
    orientation: 'building',
    graphics: { presetId: preset.presetId, categories: structuredClone(preset.categories) },
    auto: false,
  };
}
