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
 * use too (#256), so the live cut and the sheet cannot disagree.
 */

import type { SpatialNode } from '@ifc-lite/data';
import type { GeometryResult } from '@ifc-lite/geometry';
import { defaultPlanCutHeight, storeyBuildingKeys } from '@bimvoice/ifcsheet';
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
      /** The spatial tree, which tells which IfcBuilding each storey stands in (`storeyBuildingKeys`). */
      project?: SpatialNode;
    } | null;
    entities: { getName(id: number): string | null };
  } | null;
}

export interface SectionStorey {
  expressId: number;
  modelId: string;
  name: string;
  /** Floor elevation, metres, in the model's (Z-up) frame. */
  elevation: number;
  /** The IfcBuilding the storey stands in, when its file holds more than one (`storeyBuildingKeys`): a plan cut keeps under the next floor of its own building only. */
  buildingKey?: string;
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
 * Every storey across the loaded models, deduplicated at 0.5 m (federated
 * models repeat the same levels; the shortest name wins a tie) and sorted
 * top-down, the order a storey list reads in.
 */
export function collectStoreys(
  models: ReadonlyMap<string, StoreyModel>,
  legacy: StoreyModel['ifcDataStore'],
): SectionStorey[] {
  const storeys: SectionStorey[] = [];
  const collect = (modelId: string, ds: StoreyModel['ifcDataStore']) => {
    if (!ds?.spatialHierarchy) return;
    const { byStorey, storeyElevations } = ds.spatialHierarchy;
    const buildings = storeyBuildingKeys(ds, modelId);
    for (const storeyId of byStorey.keys()) {
      const elevation = storeyElevations.get(storeyId) ?? 0;
      const name = ds.entities.getName(storeyId) || `Storey #${storeyId}`;
      const buildingKey = buildings.get(storeyId);
      storeys.push({ expressId: storeyId, modelId, name, elevation, ...(buildingKey !== undefined ? { buildingKey } : {}) });
    }
  };
  if (models.size > 0) {
    for (const [modelId, model] of models) collect(modelId, model.ifcDataStore);
  } else {
    collect('legacy', legacy);
  }
  const seen = new Map<string, SectionStorey>();
  for (const s of storeys) {
    const key = (Math.round(s.elevation * 2) / 2).toFixed(2);
    const prior = seen.get(key);
    if (!prior || s.name.length < prior.name.length) seen.set(key, s);
  }
  return Array.from(seen.values()).sort((a, b) => b.elevation - a.elevation);
}

/**
 * Where a plan cut through `storey` sits: its floor plus
 * {@link defaultPlanCutHeight}, the sheet plans' rule (1.2 m, kept below the
 * next storey's floor build-up when that is closer; another building's floor
 * is not the next, `buildingKey`). `storeys` is every storey
 * of the model(s), the list the rule looks the next storey up in; it is
 * required so a caller cannot fall back to a plain floor + 1.2 m (#256).
 */
export function storeyCutElevation(storey: Pick<SectionStorey, 'elevation' | 'buildingKey'>, storeys: readonly Pick<SectionStorey, 'elevation' | 'buildingKey'>[]): number {
  return storey.elevation + defaultPlanCutHeight(storey, storeys);
}
