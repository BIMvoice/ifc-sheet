/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The Section bar's distance arithmetic (#5499, charter #5478 §6).
 *
 * The store keeps a cardinal cut as a PERCENTAGE of the model bounds along
 * its axis (`SectionPlane.position`, 0..100 inside the bounds), which is what every reader
 * (renderer, drawing generation, BCF, export) resolves against the merged
 * `shiftedBounds`. The bar shows the same cut in world METRES — "+1.20 m",
 * not "37.5 %" — because a distance is what a user reasons about, and a
 * storey elevation is a distance. These helpers are the one place the two
 * are converted, against the same bounds `useFederatedGeometry` hands the
 * renderer (the union of every VISIBLE model's `shiftedBounds`; a single
 * model's own box when there is one).
 *
 * Storeys are collected here too (shared with the floor-plan command,
 * `useFloorplanView`), because a storey is the bar's snap target: a plan cut
 * sits `defaultPlanCutHeight` above its floor, the one rule the sheet plans
 * use too (#256), over the project's levels the sheet plans are made of (which
 * storeys are one building's is what those levels say, `buildingKey`), so the
 * live cut and the sheet cannot disagree.
 */

import type { GeometryResult } from '@ifc-lite/geometry';
import { defaultPlanCutHeight } from '@bimvoice/ifcsheet';
import type { ProjectLevel } from '@/project/types';
import type { SectionPlaneAxis } from '@/store/types';

interface Vec3Like { x: number; y: number; z: number }
export interface AxisBounds { min: Vec3Like; max: Vec3Like }
export interface AxisRange { min: number; max: number }

/** A model entry's slice that the distance math reads. */
interface BoundedModel {
  visible: boolean;
  geometryResult: Pick<GeometryResult, 'coordinateInfo'> | null;
}

/** A model entry's slice that storey collection reads. */
interface StoreyModel {
  ifcDataStore: {
    spatialHierarchy?: {
      byStorey: ReadonlyMap<number, unknown>;
      storeyElevations: ReadonlyMap<number, number>;
    } | null;
    /** `getGlobalId` finds a storey's level among the project's (`storeyGlobalIds`). */
    entities: { getName(id: number): string | null; getGlobalId?(id: number): string | null | undefined };
  } | null;
}

export interface SectionStorey {
  expressId: number;
  modelId: string;
  name: string;
  /** Floor elevation, metres, in the model's (Z-up) frame. */
  elevation: number;
  /** The building of the project's level that holds the storey (`ProjectLevel.buildingKey`): storeys are listed once per height and building. */
  buildingKey?: string;
  /** The sheet plan's default cut above the floor of that level (`defaultPlanCutHeight` over the project's levels), metres. */
  cutHeight?: number;
}

/** Viewer is Y-up: `down` cuts along viewer Y (IFC Z), `front` along viewer Z (IFC Y), `side` along X. */
export function sectionAxisKey(axis: SectionPlaneAxis): 'x' | 'y' | 'z' {
  return axis === 'side' ? 'x' : axis === 'down' ? 'y' : 'z';
}

function isUsable(b: AxisBounds | undefined): b is AxisBounds {
  return !!b && (b.max.x > b.min.x || b.max.y > b.min.y || b.max.z > b.min.z);
}

/**
 * The bounds the renderer cuts against: the union of every visible model's
 * `shiftedBounds` (mirrors `useFederatedGeometry`'s merge), or the legacy
 * single-model result's box. `null` while nothing usable has loaded.
 */
export function mergedSectionBounds(
  models: ReadonlyMap<string, BoundedModel>,
  legacy: Pick<GeometryResult, 'coordinateInfo'> | null,
): AxisBounds | null {
  let acc: AxisBounds | null = null;
  const fold = (b: AxisBounds | undefined) => {
    if (!isUsable(b)) return;
    acc = acc
      ? {
          min: { x: Math.min(acc.min.x, b.min.x), y: Math.min(acc.min.y, b.min.y), z: Math.min(acc.min.z, b.min.z) },
          max: { x: Math.max(acc.max.x, b.max.x), y: Math.max(acc.max.y, b.max.y), z: Math.max(acc.max.z, b.max.z) },
        }
      : { min: { ...b.min }, max: { ...b.max } };
  };
  if (models.size > 0) {
    for (const model of models.values()) {
      if (model.visible) fold(model.geometryResult?.coordinateInfo?.shiftedBounds);
    }
  } else {
    fold(legacy?.coordinateInfo?.shiftedBounds);
  }
  return acc;
}

/** The world-unit span of `bounds` along a cut axis, or `null` when degenerate. */
export function sectionAxisRange(bounds: AxisBounds | null, axis: SectionPlaneAxis): AxisRange | null {
  if (!bounds) return null;
  const key = sectionAxisKey(axis);
  const min = bounds.min[key];
  const max = bounds.max[key];
  return Number.isFinite(min) && Number.isFinite(max) && max > min ? { min, max } : null;
}

/** `position` (0..100 of `range`) as a world coordinate along the axis. */
export function percentToWorld(position: number, range: AxisRange): number {
  return range.min + (position / 100) * (range.max - range.min);
}

/**
 * A world coordinate along the axis as a `position`: the exact inverse of
 * `percentToWorld`, NOT clamped. A plane outside the bounds (a plan cut above
 * the model top, an elevation standing outside the facade) is below 0 or past
 * 100, and every reader turns it back into the same metres. Clamping here
 * moved such a cut onto the face of the bounds, i.e. onto geometry (#226).
 */
export function worldToPercent(world: number, range: AxisRange): number {
  return ((world - range.min) / (range.max - range.min)) * 100;
}

/**
 * A world coordinate as the Section bar slider's position: the one clamped
 * conversion, for a cut the user drags. The slider spans the model (0..100)
 * widened to include the plane it already holds (`current`, a position), so a
 * plane standing beyond the model stays reachable and a drag cannot push it
 * further out. A programmatic placement (a storey's plan cut, an alignment
 * station) goes through `worldToPercent`, never this.
 */
export function worldToSliderPercent(world: number, range: AxisRange, current = 50): number {
  const lo = Math.min(0, current);
  const hi = Math.max(100, current);
  return Math.min(hi, Math.max(lo, worldToPercent(world, range)));
}

/** The world span the Section bar slider walks: the model's, widened to the plane it holds. */
export function sliderWorldRange(range: AxisRange, current: number): AxisRange {
  return {
    min: Math.min(range.min, percentToWorld(current, range)),
    max: Math.max(range.max, percentToWorld(current, range)),
  };
}

/**
 * Every storey across the loaded models, deduplicated at 0.5 m within a
 * building (federated models repeat the same levels; the highest storey wins,
 * as a level stands at its highest floor, so its cut is the sheet plan's, and
 * of two as high the shortest name; two buildings' storeys at one height are
 * both listed) and sorted
 * top-down, the order a storey list reads in. A storey that one of the
 * project's `levels` holds carries that level's building and the sheet plan's
 * cut of it, so the live cut is the sheet's.
 */
export function collectStoreys(
  models: ReadonlyMap<string, StoreyModel>,
  legacy: StoreyModel['ifcDataStore'],
  levels: readonly ProjectLevel[] = [],
): SectionStorey[] {
  const storeys: SectionStorey[] = [];
  const collect = (modelId: string, ds: StoreyModel['ifcDataStore']) => {
    if (!ds?.spatialHierarchy) return;
    const { byStorey, storeyElevations } = ds.spatialHierarchy;
    for (const storeyId of byStorey.keys()) {
      const elevation = storeyElevations.get(storeyId) ?? 0;
      const name = ds.entities.getName(storeyId) || `Storey #${storeyId}`;
      const globalId = ds.entities.getGlobalId?.(storeyId);
      const level = globalId ? levels.find((l) => l.storeyGlobalIds.includes(globalId)) : undefined;
      storeys.push({
        expressId: storeyId, modelId, name, elevation,
        ...(level?.buildingKey !== undefined ? { buildingKey: level.buildingKey } : {}),
        ...(level ? { cutHeight: defaultPlanCutHeight(level, levels) } : {}),
      });
    }
  };
  if (models.size > 0) {
    for (const [modelId, model] of models) collect(modelId, model.ifcDataStore);
  } else {
    collect('legacy', legacy);
  }
  const seen = new Map<string, SectionStorey>();
  for (const s of storeys) {
    const key = `${s.buildingKey ?? ''}:${(Math.round(s.elevation * 2) / 2).toFixed(2)}`;
    const prior = seen.get(key);
    if (!prior || s.elevation > prior.elevation || (s.elevation === prior.elevation && s.name.length < prior.name.length)) seen.set(key, s);
  }
  return Array.from(seen.values()).sort((a, b) => b.elevation - a.elevation);
}

/**
 * Where a plan cut through `storey` sits: its floor plus
 * {@link defaultPlanCutHeight}, the sheet plans' rule (1.2 m, kept below the
 * next storey's floor build-up when that is closer): the sheet plan's cut of
 * the storey's level (`cutHeight`, over the project's levels, where another
 * building's floor is not the next), else the rule over `storeys`, every
 * storey of the model(s), the list the rule looks the next storey up in; it is
 * required so a caller cannot fall back to a plain floor + 1.2 m (#256).
 */
export function storeyCutElevation(storey: Pick<SectionStorey, 'elevation' | 'cutHeight'>, storeys: readonly Pick<SectionStorey, 'elevation'>[]): number {
  return storey.elevation + (storey.cutHeight ?? defaultPlanCutHeight(storey, storeys));
}
