/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Discipline plans, the starters under "Add a drawing": a structural plan, a
 * foundation plan and a roof plan. Each is an ordinary plan view made with
 * its settings preset: a level, a cut height and view depth, graphics (the
 * view's own `graphics`: a preset and per-category pens) and `discipline`,
 * the element filter that decides WHICH elements the plan draws. The presets
 * are the engine's (`discipline-plans.ts` in `@bimvoice/ifcsheet`), which the
 * starting set makes its foundation plan with. The filter is the one thing a
 * category switch cannot say (a wall is structural when
 * its LoadBearing property says so, a wall is a foundation wall when it
 * stands on the lowest storey below ±0.00), so it is a predicate over
 * `ElementFacts`. Pure; `discipline-facts.ts` reads the facts off the model.
 *
 * Selection rules, by IFC class:
 *
 * - Structural: IfcColumn, IfcBeam, IfcMember (not a mullion), IfcSlab,
 *   IfcFooting and IfcPile are drawn unless `Pset_*Common.LoadBearing` is
 *   FALSE on them; no property means drawn. IfcWall and IfcWallStandardCase
 *   are drawn only when LoadBearing is TRUE; no property means not drawn.
 *   Only the plan's own storey: an element of another storey is left out
 *   (what a floor shows of the roof above is the roof plan's).
 * - Foundation: IfcFooting and IfcPile always; an IfcSlab that is a
 *   BASESLAB, or stands on the foundation storey; a wall standing on the
 *   foundation storey unless its LoadBearing is FALSE. The foundation storey
 *   is the lowest storey, and only when it lies below ±0.00 (a model with no
 *   basement has no foundation walls, its footings and ground slab still draw).
 * - Roof: IfcRoof, whatever is aggregated into one, IfcSlab of type ROOF, and
 *   the roof's penetrations: an IfcWindow of type SKYLIGHT or LIGHTDOME, or
 *   one that fills an opening in a roof or a ROOF slab.
 */

import { getInheritanceChainAcrossSchemas } from '@ifc-lite/parser';
import { isFootingOrPile, type DisciplineId } from '@bimvoice/ifcsheet';

export type { DisciplineId } from '@bimvoice/ifcsheet';

// The ids and their check are the engine's, which reads a plan's discipline from a project file (`set-read.ts`).
export { DISCIPLINE_IDS, isDisciplineId } from '@bimvoice/ifcsheet';
// The starters too: the engine's starting set makes its foundation plan with them (`startingFoundationPlan`).
export { DISCIPLINES, defaultDisciplineLevel, disciplineViewFor } from '@bimvoice/ifcsheet';

/** What the filter needs to know of one element; the host's, for a part of a wall or slab. */
export interface ElementFacts {
  /** Upper-case IFC class, `IFCWALL`. */
  className: string;
  /** Upper-case PredefinedType, '' without one. */
  predefinedType: string;
  /** `LoadBearing` of its common property set: true, false, or null when it has none. */
  loadBearing: boolean | null;
  /** Elevation of its storey, metres; null when it is on none. */
  storeyElevation: number | null;
  /** Upper-case class of what it is aggregated into (a roof's slab), '' for none. */
  aggregateClass: string;
  /** Upper-case class and PredefinedType of the element whose opening it fills (a window in a roof), '' for none. */
  hostClass: string;
  hostPredefinedType: string;
}

/** The model as the filter sees it. */
export interface DisciplineModel {
  /** Elevation of the lowest storey, metres; null for a model without storeys. */
  lowestStorey: number | null;
  /** Elevation of the storey the plan is of, metres. */
  planStorey: number | null;
}

/** A storey this far below ±0.00 or more is below ground (metres). */
export const GROUND_TOLERANCE_M = 0.05;

/**
 * The class and its supertypes, upper-case (`IFCCOLUMNSTANDARDCASE`, `IFCCOLUMN`, …, from the schema), so the
 * IFC4 subtypes (`*StandardCase`, `*ElementedCase`) count as their base class; just the class when the schema
 * does not know it.
 */
const lineages = new Map<string, readonly string[]>();
function lineage(className: string): readonly string[] {
  let chain = lineages.get(className);
  if (!chain) {
    const known = className ? getInheritanceChainAcrossSchemas(className).map((c) => c.toUpperCase()) : [];
    lineages.set(className, (chain = known.length ? known : [className]));
  }
  return chain;
}

/** Whether the upper-case class is `base` or one of its subtypes. */
const isA = (className: string, base: string): boolean => lineage(className).includes(base);

const FRAMING = ['IFCCOLUMN', 'IFCBEAM', 'IFCMEMBER', 'IFCSLAB', 'IFCFOOTING', 'IFCPILE', 'IFCPLATE'];

/** The framing class the element is (or descends from), '' for none. */
const framingBase = (className: string): string => lineage(className).find((c) => FRAMING.includes(c)) ?? '';

const isWall = (f: ElementFacts) => isA(f.className, 'IFCWALL');
const isRoofSlab = (className: string, predefined: string) => isA(className, 'IFCSLAB') && predefined === 'ROOF';
const isRoofHost = (className: string, predefined: string) => isA(className, 'IFCROOF') || isRoofSlab(className, predefined);

/** Whether `facts` stands on the foundation storey: the lowest, and below ground. */
function onFoundationStorey(facts: ElementFacts, model: DisciplineModel): boolean {
  const { lowestStorey } = model;
  if (lowestStorey === null || lowestStorey > -GROUND_TOLERANCE_M || facts.storeyElevation === null) return false;
  return sameStorey(facts.storeyElevation, lowestStorey);
}

const sameStorey = (a: number, b: number) => Math.abs(a - b) < GROUND_TOLERANCE_M;

function structural(f: ElementFacts, model: DisciplineModel): boolean {
  if (f.storeyElevation !== null && model.planStorey !== null && !sameStorey(f.storeyElevation, model.planStorey)) return false;
  if (isWall(f)) return f.loadBearing === true;
  const base = framingBase(f.className);
  if (!base) return false;
  if (base === 'IFCMEMBER' && f.predefinedType === 'MULLION') return false;
  if (base === 'IFCPLATE' && f.predefinedType === 'CURTAIN_PANEL') return false;
  return f.loadBearing !== false;
}

function foundation(f: ElementFacts, model: DisciplineModel): boolean {
  // The engine's rule, which also decides whether a starting set draws a foundation plan.
  if (isFootingOrPile(f.className)) return true;
  if (isA(f.className, 'IFCSLAB')) return f.predefinedType === 'BASESLAB' || onFoundationStorey(f, model);
  if (isWall(f)) return f.loadBearing !== false && onFoundationStorey(f, model);
  return false;
}

function roof(f: ElementFacts): boolean {
  if (isRoofHost(f.className, f.predefinedType) || isA(f.aggregateClass, 'IFCROOF')) return true;
  if (!isA(f.className, 'IFCWINDOW')) return false;
  return f.predefinedType === 'SKYLIGHT' || f.predefinedType === 'LIGHTDOME' || isRoofHost(f.hostClass, f.hostPredefinedType);
}

/** Whether a plan of `discipline` draws the element. */
export function disciplineKeeps(discipline: DisciplineId, facts: ElementFacts, model: DisciplineModel): boolean {
  switch (discipline) {
    case 'structural': return structural(facts, model);
    case 'foundation': return foundation(facts, model);
    case 'roof': return roof(facts);
  }
}
