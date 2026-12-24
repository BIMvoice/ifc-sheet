/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The views a project starts with: one floor plan per building level, the
 * four elevations and a default 3D view. `syncDefaultViews` keeps the plan
 * list in step with the loaded models without ever deleting a view: a plan
 * whose level is gone stays (the navigator shows it as unresolved), so a
 * project file opened before its models load loses nothing.
 */

import { nameOf, unnamedLevelName } from './names.js';
import type { ElevationDirection, ProjectLevel, ProjectView, PlanProjectView } from './document.js';
import { freshProjectId } from './ids.js';
import { buildingGroups, byText, keyOfBuilding } from './building-groups.js';
import type { Footprint } from './section-proposals.js';

export { freshProjectId } from './ids.js';

/** Standard architectural plan-cut height above the floor, metres. */
export const DEFAULT_PLAN_CUT_HEIGHT_M = 1.2;

/**
 * How far below the next level's floor a default plan cut stays at most,
 * metres: room for the next floor's build-up (slab, screed, finishes), which
 * reaches below that level's elevation line, typically 0.15 to 0.30 m.
 */
export const NEXT_FLOOR_CLEARANCE_M = 0.5;

/** Levels closer than this are the same level (federated models repeat them). */
export const LEVEL_MATCH_TOLERANCE_M = 0.25;

/**
 * Storeys of one building and one stated elevation whose floors (`floorY`) are closer than this are one level ({@link sameLevel}).
 * The models of one building place a storey up to a slab's depth plus screed apart (the architecture model at the finished
 * floor, the structure model at the top of the structural slab: often 0.1 to 0.5 m), and must stay one level; one building's
 * storeys stand a storey apart (2.5 m and up). One metre is above any slab offset and below any storey. It is the limit within
 * one building only: two buildings keep their own levels however close their floors ({@link levelsFromStoreys}).
 */
const FLOOR_MATCH_TOLERANCE_M = 1.0;

export const ELEVATION_DIRECTIONS: readonly ElevationDirection[] = ['north', 'east', 'south', 'west'];

/** The default name of an elevation, in the active language: stored as plain text when the view is made. */
export const elevationName = (direction: ElevationDirection): string => nameOf(`names.view.${direction}` as const);

/** The building a storey stands in (`storeyBuildings`): which storeys can be one level, and what levels of one name are named by. */
export interface StoreyBuilding {
  /** The file the storey is read from, by any key its reader tells files apart by. */
  model: string;
  /** The IfcBuilding's express id in that file. */
  id: number;
  /** Its LongName, else its Name. */
  name?: string;
  /** The plan box, in the drawing frame, of the meshes of the elements its storeys contain; absent when none has a mesh. */
  footprint?: Footprint;
}

export interface StoreyInput {
  name: string;
  /** The model gives no name and `name` was made from the height (`unnamedLevelName`): a storey the model names comes first. */
  unnamed?: true;
  elevation: number;
  globalId?: string;
  /** The storey's floor in the drawing frame (`ProjectLevel.floorY`), when its placement resolves. */
  floorY?: number;
  /** The storey's floor as a height of the model (`ProjectLevel.floorZ`), given with `floorY`. */
  floorZ?: number;
  /** The building the storey stands in; absent for a storey under none (or added in this session), which goes with any. */
  building?: StoreyBuilding;
}

/** A storey's name and elevation, named by its height when the model gives no name ({@link unnamedLevelName}). */
export function namedStorey(name: string | null | undefined, elevation: number): Pick<StoreyInput, 'name' | 'elevation' | 'unnamed'> {
  return name?.trim() ? { name, elevation } : { name: unnamedLevelName(elevation), elevation, unnamed: true };
}

/** Where a level's floor is in the drawing frame: the frame plan cuts, work planes and bands are in. */
export function levelFloorY(level: Pick<ProjectLevel, 'elevation' | 'floorY'>): number {
  return level.floorY ?? level.elevation;
}

/**
 * A level's floor as a height of the model, the frame `levelHeightAt` reads (a level mark reads it less the project's ±0.00,
 * `levelMarkFloor`): `floorZ`, else (a level made without it) where its floor is in the drawing frame, else its `Elevation`. For a
 * model near the origin the two frames are one.
 */
export function levelFloorZ(level: Pick<ProjectLevel, 'elevation' | 'floorY' | 'floorZ'>): number {
  return level.floorZ ?? levelFloorY(level);
}

/**
 * The default cut height above `level`'s floor, metres, given the `levels` of
 * the project: {@link DEFAULT_PLAN_CUT_HEIGHT_M}, kept below the build-up of
 * the next level up when that is closer than the cut would reach.
 *
 * With `gap` the distance to the next level's floor, the cut is
 * `min(1.2, max(gap - 0.5, gap / 2))`: a storey 1.0 m below the next is cut
 * at 0.5 m, 0.6 m below it at 0.3 m (the midpoint: below 1 m the clearance
 * would leave nothing above the floor). Storeys 1.7 m or more apart keep
 * exactly 1.2 m. Measured between floors (`levelFloorY`), so a slab whose top
 * sits above its storey's elevation moves both ends together; the 0.5 m
 * clearance is what covers the next slab's underside reaching below its
 * elevation line. The top level, and a project of one level, have no next
 * level and keep 1.2 m. Only the next floor of the same building counts: a
 * level of another building (`buildingKey`) is passed over. A cut a user sets
 * is stored in the view and is never recomputed from this.
 */
export function defaultPlanCutHeight(level: Pick<ProjectLevel, 'elevation' | 'floorY' | 'buildingKey'>, levels: readonly Pick<ProjectLevel, 'elevation' | 'floorY' | 'buildingKey'>[] = []): number {
  const floor = levelFloorY(level);
  let gap = Infinity;
  for (const other of levels) {
    // Another building's floor is not this one's next floor, however close (`buildingKey`).
    if (sameLevel(other, level) || (other.buildingKey !== undefined && level.buildingKey !== undefined && other.buildingKey !== level.buildingKey)) continue;
    const d = levelFloorY(other) - floor;
    if (d > 0 && d < gap) gap = d;
  }
  if (!Number.isFinite(gap)) return DEFAULT_PLAN_CUT_HEIGHT_M;
  return Math.min(DEFAULT_PLAN_CUT_HEIGHT_M, Math.max(gap - NEXT_FLOOR_CLEARANCE_M, gap / 2));
}

/**
 * How far below its cut a plan looking down sees, metres: its view depth,
 * plus the empty space between the cut and the model top when the cut is
 * above it. The cut itself stays where it is, so nothing is cut there (#226);
 * a plan above everything (a roof plan, the top storey of a model whose
 * highest element is a slab) still sees as far into the model as its depth
 * says. A depth of 0 (the plan shows its cut only) stays 0.
 */
export function planDepthBelowCut(viewDepth: number, cut: number, modelTop: number): number {
  return viewDepth > 0 ? viewDepth + Math.max(0, cut - modelTop) : viewDepth;
}

/**
 * Merge storeys from every model into levels, sorted top-down like a project browser lists them. What the model says comes
 * first: storeys of one building ({@link buildingGroups}) are one level when they are at one height ({@link sameLevel}: their
 * stated elevations within {@link LEVEL_MATCH_TOLERANCE_M}, and their floors when both resolve within 1 m); two buildings keep
 * their own levels however close their heights. A level is named by its storey of the shortest name the model gives (of two as short, the first
 * in alphabetical order, then the higher floor) and stands at the highest floor any of its storeys resolved, whatever their names
 * ({@link highestFloor}); levels left with one name are named with their buildings ({@link nameByBuilding}). The storeys are taken
 * in an order of their own (height, floor, name, GlobalId, building), so the levels are the same whichever model loaded first.
 */
export function levelsFromStoreys(storeys: readonly StoreyInput[]): ProjectLevel[] {
  const groups = buildingGroups(storeys.flatMap((s) => (s.building ? [s.building] : [])));
  const groupOf = (s: StoreyInput): string | undefined => (s.building ? groups.get(keyOfBuilding(s.building)) : undefined);
  // One file: one IfcBuilding is one building. Two files: their groups decide; a building with no footprint yet, or a storey
  // under none, goes with any, and their heights decide, as they did before buildings were read.
  const oneBuilding = (a: StoreyInput, b: StoreyInput): boolean => {
    if (!a.building || !b.building) return true;
    if (a.building.model === b.building.model) return a.building.id === b.building.id;
    const ga = groupOf(a), gb = groupOf(b);
    return ga === undefined || gb === undefined || ga === gb;
  };
  const found: StoreyInput[][] = [];
  for (const storey of [...storeys].sort(storeyOrder)) {
    // A level that holds a storey of another building is not this storey's, whatever its height.
    const members = found.find((m) => m.every((other) => sameLevel(other, storey) && oneBuilding(other, storey)));
    if (members) members.push(storey);
    else found.push([storey]);
  }
  // A building with no footprint yet whose storey went into a level of a group stands in that group (`buildingKey`).
  const adopted = new Map<string, string>();
  for (const members of found) {
    const group = members.map(groupOf).find((g) => g !== undefined);
    if (group === undefined) continue;
    for (const s of members) if (s.building && !adopted.has(keyOfBuilding(s.building))) adopted.set(keyOfBuilding(s.building), group);
  }
  const keyOf = (s: StoreyInput): string | undefined => (s.building ? groupOf(s) ?? adopted.get(keyOfBuilding(s.building)) ?? keyOfBuilding(s.building) : undefined);
  const namedBy = new Map<ProjectLevel, StoreyInput>();
  const levels = found.map((members): ProjectLevel => {
    // Of one name, the higher floor: the finished floor of the architecture model over the structure model's slab.
    const named = [...members].sort((a, b) => Number(a.unnamed ?? false) - Number(b.unnamed ?? false) || a.name.length - b.name.length || byText(a.name, b.name) || (b.floorY ?? -Infinity) - (a.floorY ?? -Infinity) || storeyOrder(a, b));
    const floor = highestFloor(members);
    const building = named.map(keyOf).find((k) => k !== undefined);
    // The Elevation of the storey it stands at: a structure model stating its slab top must not move the ±0.00 (`projectDatum`).
    const { elevation } = floor ?? members[0];
    const level: ProjectLevel = {
      // Named here again when the model gives no name: the command line reads the storeys before it knows the project's language.
      name: named[0].unnamed ? unnamedLevelName(elevation) : named[0].name,
      elevation,
      storeyGlobalIds: [...new Set(members.flatMap((s) => (s.globalId ? [s.globalId] : [])))],
      ...(floor?.floorY !== undefined ? { floorY: floor.floorY } : {}),
      ...(floor?.floorZ !== undefined ? { floorZ: floor.floorZ } : {}),
      ...(building !== undefined ? { buildingKey: building } : {}),
    };
    namedBy.set(level, named[0]);
    return level;
  });
  nameByBuilding(levels, namedBy);
  // Two levels of one stated elevation (two buildings at different heights): the higher floor first.
  return levels.sort((a, b) => b.elevation - a.elevation || levelFloorY(b) - levelFloorY(a) || byText(a.name, b.name) || byText(a.storeyGlobalIds[0] ?? '', b.storeyGlobalIds[0] ?? ''));
}

/**
 * The storey whose floor a level stands at: the highest of its storeys' floors (`floorY`, the frame two files' floors are compared
 * in), the architecture model's finished floor over the structure model's slab, so its plan, its marks and the project's ±0.00
 * read one floor, `floorY` and `floorZ` from the one storey; of two as high, the first in {@link storeyOrder}. None when no floor
 * resolved.
 */
function highestFloor(members: readonly StoreyInput[]): StoreyInput | undefined {
  let best: StoreyInput | undefined;
  for (const s of [...members].sort(storeyOrder)) {
    if (s.floorY === undefined) continue;
    if (best === undefined || best.floorY === undefined || s.floorY > best.floorY) best = s;
  }
  return best;
}

/** The order storeys are matched in: by stated elevation, then floor (none last), name, GlobalId and building. */
function storeyOrder(a: StoreyInput, b: StoreyInput): number {
  return a.elevation - b.elevation || (a.floorY ?? Infinity) - (b.floorY ?? Infinity) || byText(a.name, b.name) || byText(a.globalId ?? '', b.globalId ?? '')
    || byText(a.building?.model ?? '', b.building?.model ?? '') || (a.building?.id ?? 0) - (b.building?.id ?? 0);
}

/**
 * Levels left with one name, two buildings' "Ground", are each named with the building of the storey it takes its name from:
 * "Ground (House A)", "Ground (House B)", keeping the storeys' own name (`storeyName`). Only when every one of them has a named
 * building and no two the same name; else they keep the name, and their plans are told apart as any two views of one name are
 * (`uniqueViewName`). The storeys of a model of one building share their building, so its levels keep their names.
 */
function nameByBuilding(levels: readonly ProjectLevel[], namedBy: ReadonlyMap<ProjectLevel, StoreyInput>): void {
  const byName = new Map<string, ProjectLevel[]>();
  for (const level of levels) {
    const key = level.name.trim().toLowerCase();
    byName.set(key, [...(byName.get(key) ?? []), level]);
  }
  for (const same of byName.values()) {
    if (same.length < 2) continue;
    const buildings = same.map((l) => namedBy.get(l)?.building?.name?.trim() ?? '');
    if (buildings.some((b) => !b) || new Set(buildings.map((b) => b.toLowerCase())).size < buildings.length) continue;
    for (const [i, level] of same.entries()) {
      level.storeyName = level.name;
      level.name = `${level.name} (${buildings[i]})`;
    }
  }
}

export function sameElevation(a: number, b: number): boolean {
  return Math.abs(a - b) < LEVEL_MATCH_TOLERANCE_M;
}

/**
 * Whether two storeys, or levels, of one building are at one height: their stated elevations within
 * {@link LEVEL_MATCH_TOLERANCE_M}, and their floors in the drawing frame (`floorY`) within {@link FLOOR_MATCH_TOLERANCE_M} when
 * both resolve. The architecture and structure models of one building state one elevation for floors a slab apart, and stay
 * one level. Without a floor, the stated elevation alone, as before. Which building is not asked here: storeys of two buildings
 * are never one level ({@link levelsFromStoreys}).
 */
export function sameLevel(a: Pick<ProjectLevel, 'elevation' | 'floorY'>, b: Pick<ProjectLevel, 'elevation' | 'floorY'>): boolean {
  if (!sameElevation(a.elevation, b.elevation)) return false;
  return a.floorY === undefined || b.floorY === undefined || Math.abs(a.floorY - b.floorY) < FLOOR_MATCH_TOLERANCE_M;
}

/**
 * The loaded level a stored one stands for (a plan's, a cut-away's): the one that holds one of its storeys, else the first at
 * its stated elevation (a level with no storey ids, or a model whose GlobalIds changed).
 */
export function resolveLevel<L extends Pick<ProjectLevel, 'elevation' | 'storeyGlobalIds'>>(stored: Pick<ProjectLevel, 'elevation' | 'storeyGlobalIds'>, levels: readonly L[]): L | undefined {
  const byId = levels.find((l) => l.storeyGlobalIds.some((g) => stored.storeyGlobalIds.includes(g)));
  return byId ?? levels.find((l) => sameElevation(l.elevation, stored.elevation));
}

/** The level a plan view resolves to among the loaded ones, if any. */
export function resolvePlanLevel(view: PlanProjectView, levels: readonly ProjectLevel[]): ProjectLevel | undefined {
  return resolveLevel(view.level, levels);
}

/**
 * Whether `view` is a plan of `level`: the level it resolves to among all the loaded `levels`, not among `level` alone, where
 * the elevation fallback would take one building's "Ground" plan for the other's at the same stated elevation.
 */
export function isPlanOf(view: PlanProjectView, level: ProjectLevel, levels: readonly ProjectLevel[]): boolean {
  return resolvePlanLevel(view, levels) === level;
}

/** The levels of `levels` that none of `plans` is a plan of ({@link isPlanOf}), in their order. */
export function levelsWithoutPlan(plans: readonly PlanProjectView[], levels: readonly ProjectLevel[]): ProjectLevel[] {
  const drawn = new Set(plans.map((p) => resolvePlanLevel(p, levels)));
  return levels.filter((level) => !drawn.has(level));
}

/**
 * Whether two plans are of one storey, as a set lists them (`allPlans`): they name a storey in common; when either names none,
 * their stated elevations are one. Two buildings' storeys stating one elevation are named by different storeys, and stay apart.
 * A level without the list names none: a project file always has it (`readLevel`), a view added in memory may not.
 */
export function plansOfOneLevel(
  a: { level: Pick<ProjectLevel, 'elevation'> & { storeyGlobalIds?: readonly string[] } },
  b: { level: Pick<ProjectLevel, 'elevation'> & { storeyGlobalIds?: readonly string[] } },
): boolean {
  const ids = a.level.storeyGlobalIds ?? [];
  const other = b.level.storeyGlobalIds ?? [];
  if (ids.length > 0 && other.length > 0) return ids.some((g) => other.includes(g));
  return sameElevation(a.level.elevation, b.level.elevation);
}

/** `base`, or `base (2)`, `base (3)`… — the first name no other view uses (case-insensitive). */
export function uniqueViewName(base: string, views: readonly Pick<ProjectView, 'name'>[]): string {
  const taken = new Set(views.map((v) => v.name.toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base} (${n})`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}

export function planViewFor(level: ProjectLevel, views: readonly ProjectView[], now = Date.now(), levels: readonly ProjectLevel[] = []): PlanProjectView {
  return {
    id: freshProjectId('view'),
    kind: 'plan',
    name: uniqueViewName(level.name, views),
    // The frame-derived floor stays with the live level (`levelFloorY`), never in the saved view.
    level: { name: level.name, elevation: level.elevation, storeyGlobalIds: [...level.storeyGlobalIds] },
    cutHeight: defaultPlanCutHeight(level, levels),
    // A new plan is drawn square to the building; one saved without the field stays on true north (`plan-orientation.ts`).
    orientation: 'building',
    auto: true,
    createdAt: now,
  };
}

/** The views a brand-new project gets for `levels`. */
export function defaultViews(levels: readonly ProjectLevel[], now = Date.now()): ProjectView[] {
  const views: ProjectView[] = [];
  for (const level of levels) views.push(planViewFor(level, views, now, levels));
  for (const direction of ELEVATION_DIRECTIONS) {
    views.push({ id: freshProjectId('view'), kind: 'elevation', name: elevationName(direction), direction, auto: true, createdAt: now });
  }
  views.push({ id: freshProjectId('view'), kind: '3d', name: '{3D}', viewpoint: null, auto: true, createdAt: now });
  return views;
}

/**
 * Add a plan for every loaded level no plan resolves to yet. Returns the
 * same array when nothing changed, so callers can skip a store write.
 */
export function syncDefaultViews(views: readonly ProjectView[], levels: readonly ProjectLevel[], now = Date.now()): readonly ProjectView[] {
  // A discipline plan is a plan of its level for its discipline only: the level still gets its own.
  const plans = views.filter((v): v is PlanProjectView => v.kind === 'plan' && !v.discipline);
  const missing = levelsWithoutPlan(plans, levels);
  if (missing.length === 0) return views;
  const next = [...views];
  for (const level of missing) next.push(planViewFor(level, next, now, levels));
  return next;
}
