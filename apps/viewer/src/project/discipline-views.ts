/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Discipline plans, the starters under "Add a drawing": a structural plan, a
 * foundation plan and a roof plan. Each is an ordinary plan view made with
 * its settings preset: a level, a cut height and view depth, graphics (the
 * view's own `graphics`: a preset and per-category pens) and `discipline`,
 * the element filter that decides WHICH elements the plan draws. The presets
 * and the filter are the engine's (`discipline-plans.ts` and
 * `discipline-filter.ts` in `@bimvoice/ifcsheet`): the starting set makes its
 * foundation plan with the one, and `ifcsheet build` draws a discipline plan
 * through the other, so the app and the engine draw the same elements.
 * `discipline-facts.ts` reads the facts off the app's models.
 */

export type { DisciplineId, DisciplineModel, DisciplineElementFacts } from '@bimvoice/ifcsheet';

// The ids and their check are the engine's, which reads a plan's discipline from a project file (`set-read.ts`).
export { DISCIPLINE_IDS, isDisciplineId } from '@bimvoice/ifcsheet';
// The starters too: the engine's starting set makes its foundation plan with them (`startingFoundationPlan`).
export { DISCIPLINES, defaultDisciplineLevel, disciplineViewFor } from '@bimvoice/ifcsheet';
// And the filter, which `ifcsheet build` draws a discipline plan with.
export { disciplineKeeps } from '@bimvoice/ifcsheet';
