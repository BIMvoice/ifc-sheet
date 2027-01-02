/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What a discipline plan leaves out of its drawing: the facts of each drawn element read off its model, asked of the rule
 * (`discipline-rule.ts`). The walk that reads them is one (`readDisciplineFacts`); where it reads is the caller's: the app hands it its
 * session, edits included (`discipline-facts.ts` there), the engine a parsed store (`discipline-store-facts.ts`).
 */

import { RelationshipType } from '@ifc-lite/data';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { disciplineKeeps, type DisciplineModel, type DisciplineFacts } from './discipline-rule.js';
import type { PlanProjectView, ProjectLevel, ProjectView } from './document.js';
import type { LabelElement } from './labels/label-resolve.js';
import { elementShown } from './element-graphics.js';
import { drawnBySymbol } from './plan-openings.js';
import { resolvePlanLevel } from './view-defaults.js';

/** What the facts are read from of an element: a `LabelElement`, or as much of one. */
export type FactsElement = Pick<LabelElement, 'className' | 'propertySets' | 'typePropertySets'> & { attribute(name: 'PredefinedType'): string };

/** One model as the facts are read from it, by its own express ids. */
export interface FactsSource {
  /** The element; null for an id that can be none of the model's. */
  element(id: number): FactsElement | null;
  /** The first element that `id` is related to by `type`, read from the related side (its aggregate, its opening, the opening's host). */
  relatingOf(id: number, type: RelationshipType): number | undefined;
  /** Elevation of the element's storey, metres; null when it is on none. */
  storeyElevationOf(id: number): number | null;
}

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

/**
 * `LoadBearing` of the element's common property set (`Pset_WallCommon`,
 * `Pset_SlabCommon`…), else of its type's; null when neither has it.
 */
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

/** The facts of the element `el` reads; the relations come in from the model. Its property sets are read once the rule asks for LoadBearing: most elements are out by their storey or class. */
export function factsOf(el: FactsElement, storeyElevation: number | null, aggregateClass: string, host: { className: string; predefinedType: string } | null): DisciplineFacts {
  let loadBearing: boolean | null | undefined;
  return {
    className: el.className().toUpperCase(),
    predefinedType: el.attribute('PredefinedType').toUpperCase(),
    get loadBearing() { return loadBearing === undefined ? (loadBearing = loadBearingOf(el)) : loadBearing; },
    storeyElevation,
    aggregateClass: aggregateClass.toUpperCase(),
    hostClass: host?.className.toUpperCase() ?? '',
    hostPredefinedType: host?.predefinedType.toUpperCase() ?? '',
  };
}

/** The element whose opening `id` fills (a door's or a window's wall, a skylight's roof); undefined when the model names none. */
export function hostOfFilling(source: Pick<FactsSource, 'relatingOf'>, id: number): number | undefined {
  const opening = source.relatingOf(id, RelationshipType.FillsElement);
  return opening === undefined ? undefined : source.relatingOf(opening, RelationshipType.VoidsElement);
}

/** The facts of the element `id` of `source`; null for an id that is no element of it. */
export function readDisciplineFacts(source: FactsSource, id: number): DisciplineFacts | null {
  let at = id;
  let aggregate = source.relatingOf(at, RelationshipType.Aggregates);
  let el = source.element(at);
  // A layer part is its host: the host's class, property sets and storey.
  if (el?.className().toUpperCase() === 'IFCBUILDINGELEMENTPART' && aggregate !== undefined) {
    at = aggregate;
    aggregate = undefined;
    el = source.element(at);
  }
  if (!el) return null;
  const hostId = hostOfFilling(source, at);
  const host = hostId === undefined ? null : source.element(hostId);
  const aggregateEl = aggregate === undefined ? null : source.element(aggregate);
  const facts = factsOf(el, source.storeyElevationOf(at), aggregateEl?.className() ?? '', host && { className: host.className(), predefinedType: host.attribute('PredefinedType') });
  // Set on the facts themselves: a copy would read LoadBearing off the model at once.
  if (at !== id) facts.hostOffset = at - id;
  return facts;
}

/** `read`, remembering what it read: a drawing asks about one element for every one of its lines. */
export function rememberedFacts(read: (id: number) => DisciplineFacts | null): (id: number) => DisciplineFacts | null {
  const known = new Map<number, DisciplineFacts | null>();
  return (id) => {
    let facts = known.get(id);
    if (facts === undefined) known.set(id, (facts = read(id)));
    return facts;
  };
}

/**
 * Whether `view` leaves an element out for its discipline, by the id `factsAt` knows it by; undefined for a view that is no discipline
 * plan. `levels` are the project's storeys. An element with no facts (an id of no model) is kept.
 * `silentWallsBear`: whether no wall of the models is stated load-bearing, asked once a wall that says nothing comes up.
 */
export function disciplineOmits(view: ProjectView | undefined, levels: readonly ProjectLevel[], factsAt: (id: number) => DisciplineFacts | null, silentWallsBear?: () => boolean): ((entityId: number) => boolean) | undefined {
  if (view?.kind !== 'plan' || !view.discipline) return undefined;
  const { discipline } = view;
  const plan: PlanProjectView = view;
  let silent: boolean | undefined;
  const model: DisciplineModel = {
    lowestStorey: levels.length ? Math.min(...levels.map((l) => l.elevation)) : null,
    planStorey: (resolvePlanLevel(plan, levels) ?? plan.level).elevation,
    get silentWallsBear() { return (silent ??= silentWallsBear?.() ?? false); },
  };
  return (entityId) => {
    const facts = factsAt(entityId);
    return facts !== null && !disciplineKeeps(discipline, facts, model);
  };
}

/**
 * The elements of `meshes` that `omits` leaves out, by express id, for the generator's `seeThrough`: what a discipline plan does
 * not draw hides nothing of what it draws. Empty for a view that leaves nothing out.
 */
export function leftOutIds(meshes: readonly { expressId: number }[], omits: ((entityId: number) => boolean) | undefined): number[] {
  return omits ? [...new Set(meshes.map((m) => m.expressId))].filter(omits) : [];
}

/** Whether a view draws an element, by its id in the drawing and its class. */
export type DrawsElement = (id: number, ifcType: string | undefined) => boolean;

/** What a discipline plan is painted with: what its discipline keeps (`omits`) less what the view hides by category or one by one. What tags, labels and dimensions the plan reads this. */
export function disciplineDrawn(view: ProjectView, omits: Omits | undefined, guidOf: (id: number) => string | null | undefined): DrawsElement {
  const known = new Map<number, boolean>();
  return (id, ifcType) => {
    let draws = known.get(id);
    if (draws === undefined) known.set(id, (draws = !omits?.(id, ifcType) && elementShown(view.graphics, guidOf(id), ifcType)));
    return draws;
  };
}

/**
 * What DIMALL reads of a discipline plan: what it draws, and the doors and windows of the walls it draws. The plan shows the gap
 * such a door or window leaves in its wall, and DIMALL measures the wall's ends there and closes the building's outline across it;
 * without them a wall with openings is separate pieces and gets no dimension. One whose model names no wall is kept: DIMALL
 * reads it only when it fills a gap between drawn walls.
 */
export function disciplineMeasured(draws: DrawsElement, hostOf: (id: number) => { id: number; className: string } | null): DrawsElement {
  return (id, ifcType) => {
    if (!drawnBySymbol(ifcType)) return draws(id, ifcType);
    const host = hostOf(id);
    return host === null || draws(host.id, host.className);
  };
}

/** `drawing` with only the elements `draws` keeps. */
export function drawingWith(drawing: Drawing2D, draws: DrawsElement): Drawing2D {
  const kept = (e: { entityId: number; ifcType?: string }) => draws(e.entityId, e.ifcType);
  return { ...drawing, cutPolygons: drawing.cutPolygons.filter(kept), projectionPolygons: drawing.projectionPolygons.filter(kept), lines: drawing.lines.filter(kept) };
}

type Omits = (entityId: number, ifcType: string | undefined) => boolean;

/** The extent of the lines and cut faces of `drawing` that `omits` keeps; null when none is left. */
export function boundsKept(drawing: Drawing2D, omits: Omits): Drawing2D['bounds'] | null {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const take = (x: number, y: number): void => {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };
  for (const l of drawing.lines) if (!omits(l.entityId, l.ifcType)) { take(l.line.start.x, l.line.start.y); take(l.line.end.x, l.line.end.y); }
  for (const p of drawing.cutPolygons) if (!omits(p.entityId, p.ifcType)) for (const q of p.polygon.outer) take(q.x, q.y);
  return minX <= maxX ? { min: { x: minX, y: minY }, max: { x: maxX, y: maxY } } : null;
}

/** `drawing` without the lines and faces of the elements `omits` leaves out, framed on what is left (on the drawing as it was when nothing is). */
export function drawingWithout(drawing: Drawing2D, omits: Omits): Drawing2D {
  const kept = <T extends { entityId: number; ifcType: string }>(rows: readonly T[]): T[] => rows.filter((r) => !omits(r.entityId, r.ifcType));
  const lines = kept(drawing.lines);
  const cutPolygons = kept(drawing.cutPolygons);
  return {
    ...drawing,
    lines,
    cutPolygons,
    projectionPolygons: kept(drawing.projectionPolygons),
    ...(drawing.layerBaseCutPolygons ? { layerBaseCutPolygons: kept(drawing.layerBaseCutPolygons) } : {}),
    bounds: boundsKept(drawing, omits) ?? drawing.bounds,
  };
}
