/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The discipline plans' starters (a structural plan, a foundation plan, a roof plan): each an ordinary plan view made with
 * its settings preset, a level, a cut height and view depth, its own graphics and `discipline`, the element filter the
 * app's `discipline-views.ts` applies. The app's "Add a drawing" makes them by hand; the starting set (`default-set.ts`,
 * and the app's `ensureDrawingSet`) makes the foundation plan when the building has footings or piles. One definition
 * for both, here.
 *
 * What makes a foundation plan worth starting with is an element it draws as a foundation: an IfcFooting or an IfcPile,
 * or a subtype of either in any schema (`isFootingOrPile`, the rule the foundation filter keeps them by). The IFC4.3
 * IfcDeepFoundation and IfcCaissonFoundation are neither: a foundation plan's filter does not keep them, so they make no
 * foundation plan (the lowest plans still see down to them, `foundation-plan.ts`).
 */

import { getInheritanceChainAcrossSchemas } from '@ifc-lite/parser';
import type { MeshData } from '@ifc-lite/geometry';
import type { CategoryGraphics, DisciplineId, PlanProjectView, ProjectLevel, ProjectView } from './document.js';
import { freshProjectId } from './ids.js';
import { nameOf, type EngineNameKey } from './names.js';
import { DEFAULT_PLAN_CUT_HEIGHT_M, uniqueViewName } from './view-defaults.js';

/** The class and its supertypes, upper-case, from the schema; just the class when the schema does not know it. */
const lineages = new Map<string, readonly string[]>();
function lineageOf(className: string): readonly string[] {
  const upper = className.toUpperCase();
  let chain = lineages.get(upper);
  if (!chain) {
    const known = upper ? getInheritanceChainAcrossSchemas(upper).map((c) => c.toUpperCase()) : [];
    lineages.set(upper, (chain = known.length ? known : [upper]));
  }
  return chain;
}

/** Whether `className` (any case: `IfcFooting`, `IFCPILE`) is an IfcFooting or an IfcPile, or a subtype of either. */
export function isFootingOrPile(className: string): boolean {
  const chain = lineageOf(className);
  return chain.includes('IFCFOOTING') || chain.includes('IFCPILE');
}

/** Whether `meshes` hold a footing or a pile (`isFootingOrPile`). */
export function hasFootingsOrPiles(meshes: readonly Pick<MeshData, 'ifcType'>[] | null | undefined): boolean {
  return (meshes ?? []).some((m) => m.ifcType !== undefined && isFootingOrPile(m.ifcType));
}

type Categories = Record<string, CategoryGraphics>;

const hidden = (...ids: string[]): Categories => Object.fromEntries(ids.map((id) => [id, { visible: false }]));

export interface DisciplinePreset {
  /** The name a plan of it is given, `{level}` its level's name (`names.ts`). */
  nameKey: EngineNameKey;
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
const ROOF_CUT_HEIGHT_M = 100;

export const DISCIPLINES: Record<DisciplineId, DisciplinePreset> = {
  structural: {
    nameKey: 'names.view.discipline.structural',
    cutHeight: DEFAULT_PLAN_CUT_HEIGHT_M,
    viewDepth: DEFAULT_PLAN_CUT_HEIGHT_M,
    presetId: 'preset-structural',
    categories: {
      walls: { lineWeight: 'heavy' }, columns: { lineWeight: 'heavy' }, beams: { lineWeight: 'heavy' },
      slabs: { lineWeight: 'medium' }, other: { lineWeight: 'heavy' }, coverings: { lineWeight: 'heavy' },
      ...hidden('doors', 'windows', 'stairs', 'railings', 'spaces', 'furniture', 'roofs'),
    },
  },
  foundation: {
    nameKey: 'names.view.discipline.foundation',
    cutHeight: 1,
    viewDepth: 6,
    presetId: 'preset-monochrome',
    categories: {
      walls: { lineWeight: 'heavy' }, slabs: { lineWeight: 'medium' }, other: { lineWeight: 'heavy' }, coverings: { lineWeight: 'heavy' },
      ...hidden('doors', 'windows', 'columns', 'beams', 'stairs', 'railings', 'spaces', 'furniture', 'roofs'),
    },
  },
  roof: {
    nameKey: 'names.view.discipline.roof',
    cutHeight: ROOF_CUT_HEIGHT_M,
    viewDepth: ROOF_CUT_HEIGHT_M,
    presetId: 'preset-monochrome',
    categories: {
      roofs: { lineWeight: 'heavy' }, slabs: { lineWeight: 'heavy' }, windows: { lineWeight: 'medium' },
      ...hidden('walls', 'doors', 'columns', 'beams', 'stairs', 'railings', 'spaces', 'furniture', 'coverings', 'other'),
    },
  },
};

/** The level a discipline plan sits on when it is not picked: the foundation plan on the lowest, the roof plan on the highest. */
export function defaultDisciplineLevel(discipline: DisciplineId, levels: readonly ProjectLevel[]): ProjectLevel | undefined {
  if (discipline === 'structural') return undefined;
  return [...levels].sort((a, b) => a.elevation - b.elevation)[discipline === 'foundation' ? 0 : levels.length - 1];
}

/** The plan view of `discipline` on `level`, set up as its starter, named in the installed language and unique among `views`. */
export function disciplineViewFor(discipline: DisciplineId, level: ProjectLevel, views: readonly Pick<ProjectView, 'name'>[]): Omit<PlanProjectView, 'createdAt'> {
  const preset = DISCIPLINES[discipline];
  return {
    id: freshProjectId('view'),
    kind: 'plan',
    name: uniqueViewName(nameOf(preset.nameKey, { level: level.name }), views),
    // The frame-derived floor stays with the live level (`levelFloorY`), never in the saved view (as `planViewFor`).
    level: { name: level.name, elevation: level.elevation, storeyGlobalIds: [...level.storeyGlobalIds] },
    cutHeight: preset.cutHeight,
    viewDepth: preset.viewDepth,
    discipline,
    // A new plan is drawn square to the building (`plan-orientation.ts`).
    orientation: 'building',
    graphics: { presetId: preset.presetId, categories: structuredClone(preset.categories) },
    auto: false,
  };
}

/**
 * The foundation plan a new starting set draws: the foundation starter on the lowest level (`defaultDisciplineLevel`), when
 * the building has footings or piles (`footingsOrPiles`, `hasFootingsOrPiles` over the meshes the set's extent is framed
 * on). Null without them, without levels, or when `views` hold a foundation plan already. The engine's set and the app's
 * both ask here, so the two make the same view.
 */
export function startingFoundationPlan(footingsOrPiles: boolean, views: readonly ProjectView[], levels: readonly ProjectLevel[]): Omit<PlanProjectView, 'createdAt'> | null {
  if (!footingsOrPiles || views.some((v) => v.kind === 'plan' && v.discipline === 'foundation')) return null;
  const level = defaultDisciplineLevel('foundation', levels);
  return level ? disciplineViewFor('foundation', level, views) : null;
}
