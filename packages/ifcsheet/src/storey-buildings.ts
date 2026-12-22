/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The building each storey stands in, by name (`StoreyInput.building`). Two buildings on a slope both have a "Ground" at a
 * stated elevation of 0.0, at different heights: they are two levels (`sameLevel`), and their building is what names them apart
 * (`levelsFromStoreys`). The viewer's level list (`project/model-levels.ts`) and the headless engine's (`model.ts`) both read it
 * here, so the app and the CLI name the levels alike.
 */

import { IfcTypeEnum, type SpatialNode } from '@ifc-lite/data';

/**
 * The name of the nearest IfcBuilding above each storey of the spatial tree under `project`, by the storey's express id: its
 * LongName, the descriptive one, else its Name. A storey under no building, or under one with neither, is left out.
 */
export function storeyBuildings(project: SpatialNode | undefined): Map<number, string> {
  const out = new Map<number, string>();
  if (!project) return out;
  const seen = new Set<SpatialNode>();
  const stack: { node: SpatialNode; building: string | undefined }[] = [{ node: project, building: undefined }];
  for (let next = stack.pop(); next; next = stack.pop()) {
    const { node } = next;
    // The tree is built with one parent per node; a node met twice is skipped all the same.
    if (seen.has(node)) continue;
    seen.add(node);
    const building = node.type === IfcTypeEnum.IfcBuilding ? (node.longName?.trim() || node.name.trim() || undefined) : next.building;
    if (node.type === IfcTypeEnum.IfcBuildingStorey && building) out.set(node.expressId, building);
    for (const child of node.children) stack.push({ node: child, building });
  }
  return out;
}
