/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The rooms, doors and windows a reload brought (#991): the elements of those three kinds that the new version has and
 * the version before it did not, by GlobalId. TAGALL tags exactly these kinds. Pure apart from the one read of the
 * loaded models.
 */

import { useViewerStore } from '@/store';

export type TaggedKind = 'room' | 'door' | 'window';

export const TAGGED_KINDS: readonly TaggedKind[] = ['room', 'door', 'window'];

export interface NewElement {
  guid: string;
  kind: TaggedKind;
}

const TYPES = ['IFCSPACE', 'IFCDOOR', 'IFCDOORSTANDARDCASE', 'IFCWINDOW', 'IFCWINDOWSTANDARDCASE'] as const;

/** The kind a class name is tagged as (IfcDoorStandardCase is a door); null for any other class. */
export function taggedKindOf(className: string): TaggedKind | null {
  const c = className.toUpperCase();
  if (c.startsWith('IFCSPACE')) return 'room';
  if (c.startsWith('IFCDOOR')) return 'door';
  if (c.startsWith('IFCWINDOW')) return 'window';
  return null;
}

/** The GlobalIds of every room, door and window in the loaded models. */
export function loadedTaggedGuids(): Set<string> {
  const out = new Set<string>();
  for (const model of useViewerStore.getState().models.values()) {
    const store = model.ifcDataStore;
    if (!store) continue;
    for (const type of TYPES) {
      for (const id of store.entityIndex.byType.get(type) ?? []) {
        const guid = store.entities.getGlobalId(id);
        if (guid) out.add(guid);
      }
    }
  }
  return out;
}

/** Of the elements the comparison found added, the ones the version before did not have (`before`). */
export function newElementsOf(added: readonly NewElement[], before: ReadonlySet<string>): NewElement[] {
  return added.filter((e) => !before.has(e.guid));
}

/** How many of each kind. */
export function countByKind(elements: readonly NewElement[]): Record<TaggedKind, number> {
  const out: Record<TaggedKind, number> = { room: 0, door: 0, window: 0 };
  for (const e of elements) out[e.kind] += 1;
  return out;
}
