/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The "Interior elevations" command on a room: its elevations added to the
 * project and hung on one sheet together, as one undo step.
 */

import { IfcTypeEnum, type SpatialNode } from '@ifc-lite/data';
import { nameOf } from '@bimvoice/ifcsheet/names';
import { useViewerStore } from '@/store';
import { currentDrawingRuntime } from '@/lib/drawing/drawing-runtime';
import { runAsOneUndoStep } from '@/drafting/draft-store';
import { storeyOfElement } from './effective-storey';
import { renderIdGlobalId } from './element-guid';
import { interiorElevationSheet, interiorElevationViews, type InteriorElevationView } from './interior-elevations';
import { roomGeometry, roomLabel } from './interior-room';
import { addProjectView, numberingScheme, useProjectStore } from './project-store';
import type { ProjectLevel } from './types';

export type InteriorElevationsResult = { sheetId: string; sheetNumber: string; count: number } | { error: 'noRoom' | 'noFaces' };

const byName = (a: string, b: string): number => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

/** The IfcSpace node `expressId` of a spatial tree, walked without recursion. */
function spaceNode(root: SpatialNode, expressId: number): SpatialNode | null {
  const stack = [root];
  while (stack.length) {
    const node = stack.pop()!;
    if (node.expressId === expressId && node.type === IfcTypeEnum.IfcSpace) return node;
    stack.push(...node.children);
  }
  return null;
}

/** The name the views of the room with render id `renderId` carry. */
function labelOf(renderId: number): string {
  const s = useViewerStore.getState();
  const ref = s.resolveGlobalIdFromModels(renderId);
  const store = ref ? s.models.get(ref.modelId)?.ifcDataStore : undefined;
  const node = ref && store?.spatialHierarchy ? spaceNode(store.spatialHierarchy.project, ref.expressId) : null;
  return roomLabel(node?.name ?? (ref ? store?.entities.getName(ref.expressId) : undefined), node?.longName, nameOf('names.room.unnamed', { id: String(ref?.expressId ?? renderId) }));
}

/** A room to choose, by its render id, and the name of the level it is on (`null` when the model puts it on none). */
export interface InteriorRoomChoice { renderId: number; label: string; level: string | null }

/** The place of the room's level in the project's level list, and its name. A storey the list does not have keeps its own name, after the others. */
function levelOf(renderId: number, levels: readonly ProjectLevel[]): { at: number; name: string | null } {
  const s = useViewerStore.getState();
  const ref = s.resolveGlobalIdFromModels(renderId);
  const store = ref ? s.models.get(ref.modelId)?.ifcDataStore : undefined;
  const storey = ref ? storeyOfElement(ref.modelId, ref.expressId) : null;
  if (!store || storey === null) return { at: levels.length + 1, name: null };
  const guid = store.entities.getGlobalId(storey);
  const at = guid ? levels.findIndex((l) => l.storeyGlobalIds.includes(guid)) : -1;
  return at >= 0 ? { at, name: levels[at].name } : { at: levels.length, name: store.entities.getName(storey) || null };
}

/** The rooms (IfcSpace) the drawings can be made from now, level by level as the project lists its levels, by name on each. Meshes arrive in any order, so theirs is not kept. */
export function interiorRooms(): InteriorRoomChoice[] {
  const ids = new Set<number>();
  for (const m of currentDrawingRuntime().geometryResult?.meshes ?? []) if (m.ifcType === 'IfcSpace') ids.add(m.expressId);
  const { levels } = useProjectStore.getState();
  return [...ids]
    .map((renderId) => ({ renderId, label: labelOf(renderId), on: levelOf(renderId, levels) }))
    .sort((a, b) => a.on.at - b.on.at || byName(a.on.name ?? '', b.on.name ?? '') || byName(a.label, b.label) || a.renderId - b.renderId)
    .map(({ renderId, label, on }) => ({ renderId, label, level: on.name }));
}

/** Make the interior elevations of the room drawn with render id `renderId` and hang them on a new sheet. */
export function createInteriorElevations(renderId: number): InteriorElevationsResult {
  const guid = renderIdGlobalId(renderId);
  const geometry = roomGeometry(currentDrawingRuntime().geometryResult?.meshes ?? [], renderId);
  if (!guid || !geometry) return { error: 'noRoom' };
  const label = labelOf(renderId);
  const views = interiorElevationViews({ guid, label, ...geometry });
  if (views.length === 0) return { error: 'noFaces' };
  return addInteriorElevations(label, views);
}

/** Add a room's interior elevations `views` to the project and hang them on a new sheet of their own, as one undo step. */
export function addInteriorElevations(label: string, views: readonly InteriorElevationView[]): { sheetId: string; sheetNumber: string; count: number } {
  const sheet = interiorElevationSheet(label, views, useProjectStore.getState().sheets, Date.now(), numberingScheme());
  const scale = sheet.viewports?.[0]?.scale;
  runAsOneUndoStep(() => {
    for (const view of views) addProjectView({ ...view, scale });
    useProjectStore.setState({ sheets: [...useProjectStore.getState().sheets, sheet], dirty: true });
  });
  return { sheetId: sheet.id, sheetNumber: sheet.number, count: views.length };
}
