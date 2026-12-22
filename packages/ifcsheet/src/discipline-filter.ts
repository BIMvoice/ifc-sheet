/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The element filter of a discipline plan (`PlanProjectView.discipline`): WHICH elements a structural, a foundation or a
 * roof plan draws. It is the one thing a category switch cannot say (a wall is structural when its LoadBearing property
 * says so, a foundation wall when it stands on the lowest storey below ±0.00), so it is a predicate over `DisciplineElementFacts`
 * (`disciplineKeeps`), and the facts are read off a model in one way (`readElementFacts`). The app reads them through its
 * list provider and the storeys as edited in the session (`discipline-facts.ts`), `ifcsheet build` through the headless
 * ones (`discipline-filter-headless.ts`): a discipline plan draws the same elements in both.
 *
 * Selection rules, by IFC class:
 *
 * - Structural: IfcColumn, IfcBeam, IfcMember (not a mullion), IfcSlab,
 *   IfcFooting and IfcPile are drawn unless `Pset_*Common.LoadBearing` is
 *   FALSE on them; no property means drawn. IfcWall and IfcWallStandardCase
 *   are drawn only when LoadBearing is TRUE; no property means not drawn.
 *   Only the plan's own storey: an element of another storey is left out
 *   (what a floor shows of the roof above is the roof plan's).
 * - Foundation: IfcFooting and IfcPile always (`isFootingOrPile`); an IfcSlab that is a
 *   BASESLAB, or stands on the foundation storey; a wall standing on the
 *   foundation storey unless its LoadBearing is FALSE. The foundation storey
 *   is the lowest storey, and only when it lies below ±0.00 (a model with no
 *   basement has no foundation walls, its footings and ground slab still draw).
 * - Roof: IfcRoof, whatever is aggregated into one, IfcSlab of type ROOF, and
 *   the roof's penetrations: an IfcWindow of type SKYLIGHT or LIGHTDOME, or
 *   one that fills an opening in a roof or a ROOF slab.
 *
 * What makes a foundation plan worth starting with is an element it draws as a foundation, an IfcFooting or an IfcPile or a
 * subtype of either in any schema. The IFC4.3 IfcDeepFoundation and IfcCaissonFoundation are neither: the filter does not
 * keep them, so they make no foundation plan (the lowest plans still see down to them, `foundation-plan.ts`).
 */

import { RelationshipType } from '@ifc-lite/data';
import { getInheritanceChainAcrossSchemas } from '@ifc-lite/parser';
import type { DisciplineId, PlanProjectView, ProjectLevel } from './document.js';
import type { LabelElement } from './labels/label-resolve.js';
import { resolvePlanLevel } from './view-defaults.js';

/** What the filter needs to know of one element; the host's, for a part of a wall or slab. */
export interface DisciplineElementFacts {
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

/** A storey this far below ±0.00 or more is below ground, and two storeys this close are one (metres). */
const DISCIPLINE_STOREY_TOLERANCE_M = 0.05;

/**
 * The class and its supertypes, upper-case (`IFCCOLUMNSTANDARDCASE`, `IFCCOLUMN`, …, from the schema), so the IFC4
 * subtypes (`*StandardCase`, `*ElementedCase`) count as their base class; just the class when the schema does not know it.
 */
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

/** Whether the class is `base` (upper-case) or one of its subtypes. */
const isA = (className: string, base: string): boolean => lineageOf(className).includes(base);

/** Whether `className` (any case: `IfcFooting`, `IFCPILE`) is an IfcFooting or an IfcPile, or a subtype of either. */
export function isFootingOrPile(className: string): boolean {
  return isA(className, 'IFCFOOTING') || isA(className, 'IFCPILE');
}

const FRAMING = ['IFCCOLUMN', 'IFCBEAM', 'IFCMEMBER', 'IFCSLAB', 'IFCFOOTING', 'IFCPILE', 'IFCPLATE'];

/** The framing class the element is (or descends from), '' for none. */
const framingBase = (className: string): string => lineageOf(className).find((c) => FRAMING.includes(c)) ?? '';

const isWall = (f: DisciplineElementFacts) => isA(f.className, 'IFCWALL');
const isRoofSlab = (className: string, predefined: string) => isA(className, 'IFCSLAB') && predefined === 'ROOF';
const isRoofHost = (className: string, predefined: string) => isA(className, 'IFCROOF') || isRoofSlab(className, predefined);
const sameStorey = (a: number, b: number) => Math.abs(a - b) < DISCIPLINE_STOREY_TOLERANCE_M;

/** Whether `facts` stands on the foundation storey: the lowest, and below ground. */
function onFoundationStorey(facts: DisciplineElementFacts, model: DisciplineModel): boolean {
  const { lowestStorey } = model;
  if (lowestStorey === null || lowestStorey > -DISCIPLINE_STOREY_TOLERANCE_M || facts.storeyElevation === null) return false;
  return sameStorey(facts.storeyElevation, lowestStorey);
}

function structural(f: DisciplineElementFacts, model: DisciplineModel): boolean {
  if (f.storeyElevation !== null && model.planStorey !== null && !sameStorey(f.storeyElevation, model.planStorey)) return false;
  if (isWall(f)) return f.loadBearing === true;
  const base = framingBase(f.className);
  if (!base) return false;
  if (base === 'IFCMEMBER' && f.predefinedType === 'MULLION') return false;
  if (base === 'IFCPLATE' && f.predefinedType === 'CURTAIN_PANEL') return false;
  return f.loadBearing !== false;
}

function foundation(f: DisciplineElementFacts, model: DisciplineModel): boolean {
  if (isFootingOrPile(f.className)) return true;
  if (isA(f.className, 'IFCSLAB')) return f.predefinedType === 'BASESLAB' || onFoundationStorey(f, model);
  if (isWall(f)) return f.loadBearing !== false && onFoundationStorey(f, model);
  return false;
}

function roof(f: DisciplineElementFacts): boolean {
  if (isRoofHost(f.className, f.predefinedType) || isA(f.aggregateClass, 'IFCROOF')) return true;
  if (!isA(f.className, 'IFCWINDOW')) return false;
  return f.predefinedType === 'SKYLIGHT' || f.predefinedType === 'LIGHTDOME' || isRoofHost(f.hostClass, f.hostPredefinedType);
}

/** Whether a plan of `discipline` draws the element. */
export function disciplineKeeps(discipline: DisciplineId, facts: DisciplineElementFacts, model: DisciplineModel): boolean {
  switch (discipline) {
    case 'structural': return structural(facts, model);
    case 'foundation': return foundation(facts, model);
    case 'roof': return roof(facts);
  }
}

/** The model as a plan's filter sees it: the lowest of the project's `levels`, and the level the plan is of (`resolvePlanLevel`, else its own). */
export function disciplineModelOf(view: PlanProjectView, levels: readonly ProjectLevel[]): DisciplineModel {
  return {
    lowestStorey: levels.length ? Math.min(...levels.map((l) => l.elevation)) : null,
    planStorey: (resolvePlanLevel(view, levels) ?? view.level).elevation,
  };
}

/** What the facts read of an element: its class, PredefinedType and property sets, as a label reads them (the lists' data provider). */
export type FactsElement = Pick<LabelElement, 'className' | 'attribute' | 'propertySets' | 'typePropertySets'>;

const COMMON_SET = /^Pset_\w+Common$/i;

function asBoolean(value: unknown): boolean | null {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const v = value.trim().toUpperCase();
    if (v === 'TRUE' || v === '.T.' || v === 'T') return true;
    if (v === 'FALSE' || v === '.F.' || v === 'F') return false;
  }
  return null;
}

/** `LoadBearing` of the element's common property set (`Pset_WallCommon`, `Pset_SlabCommon`…), else of its type's; null when neither has it. */
export function loadBearingOf(el: Pick<FactsElement, 'propertySets' | 'typePropertySets'>): boolean | null {
  for (const sets of [el.propertySets(), el.typePropertySets()]) {
    for (const set of sets) {
      if (!COMMON_SET.test(set.name)) continue;
      const found = set.properties.find((p) => p.name.toLowerCase() === 'loadbearing');
      const value = found ? asBoolean(found.value) : null;
      if (value !== null) return value;
    }
  }
  return null;
}

/** The facts of the element `el` reads; the relations come in from the model. */
export function factsOf(el: FactsElement, storeyElevation: number | null, aggregateClass: string, host: { className: string; predefinedType: string } | null): DisciplineElementFacts {
  return {
    className: el.className().toUpperCase(),
    predefinedType: el.attribute('PredefinedType').toUpperCase(),
    loadBearing: loadBearingOf(el),
    storeyElevation,
    aggregateClass: aggregateClass.toUpperCase(),
    hostClass: host?.className.toUpperCase() ?? '',
    hostPredefinedType: host?.predefinedType.toUpperCase() ?? '',
  };
}

/** Where the facts are read: an element's reader, the first element related to one (read inverse: what aggregates it, the opening it fills, the element an opening voids), and the elevation of its storey. */
export interface FactsSource<Ref> {
  element(at: Ref): FactsElement | null;
  related(at: Ref, type: RelationshipType): Ref | null;
  storeyElevation(at: Ref): number | null;
}

/** The facts of the element at `ref`; a part of a wall or slab (IfcBuildingElementPart) is its host's facts. Null for no element. */
export function readElementFacts<Ref>(source: FactsSource<Ref>, ref: Ref): DisciplineElementFacts | null {
  let at = ref;
  let aggregate = source.related(at, RelationshipType.Aggregates);
  let el = source.element(at);
  // A layer part is its host: the host's class, property sets and storey.
  if (el?.className().toUpperCase() === 'IFCBUILDINGELEMENTPART' && aggregate !== null) {
    at = aggregate;
    aggregate = null;
    el = source.element(at);
  }
  if (!el) return null;
  // The element an opening cuts, for what fills one (a window in a roof).
  const opening = source.related(at, RelationshipType.FillsElement);
  const hostAt = opening === null ? null : source.related(opening, RelationshipType.VoidsElement);
  const hostEl = hostAt === null ? null : source.element(hostAt);
  const host = hostEl ? { className: hostEl.className(), predefinedType: hostEl.attribute('PredefinedType') } : null;
  const aggregateEl = aggregate === null ? null : source.element(aggregate);
  return factsOf(el, source.storeyElevation(at), aggregateEl?.className() ?? '', host);
}
