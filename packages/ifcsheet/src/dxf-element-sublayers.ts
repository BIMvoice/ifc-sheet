/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The sublayers of the element layer standard's generic layer (`GENERIC_LAYER`, X-ELEM): a model's proxies, and the other classes that do
 * not say what they are (`GENERIC_CLASSES`), each on a layer named for what it is, so an office can switch off the furniture that was
 * modelled as proxies and keep the rest. One rule for the engine's sheets and the app's (`elementSublayersOf`).
 *
 * The name is the first of these that leaves something once written as a layer name (`sublayerName`): the Name of the element's type
 * (IfcRelDefinesByType), its ObjectType, its Name. An element with none of them stays on the plain generic layer.
 *
 * At most `SUBLAYER_CAP` names of a model become layers. A model whose proxies each carry a name of their own (an export that numbers
 * them) would otherwise write a layer per element, thousands of them, and no one switches a layer table like that. Over the cap the
 * names the most elements share are kept, a name only one element has is never one of them, and the rest stay on the plain generic
 * layer. The names are read from the file as it was loaded, once per model, so every sheet and every file of a set names them alike.
 */

import { RelationshipType } from '@ifc-lite/data';
import { extractEntityAttributesOnDemand, type IfcDataStore } from '@ifc-lite/parser';
import { curtainPanelIdsOf } from './curtain-panel.js';
import { GENERIC_CLASSES, isModelUnits, type DxfExportOptions, type DxfSheetOptions } from './dxf-export-options.js';

/**
 * How many sublayers a model's generic elements get. The element standard's own class layers are about twenty; 48 more (96 with their
 * `-HIDD` twins) is still a list a person reads and switches in a CAD layer palette, and a type or a category list of a building model
 * rarely holds more kinds of loose object than that.
 */
export const SUBLAYER_CAP = 48;

/** The longest sublayer name: with the generic layer's name before it and `-HIDD` after, well inside the 255 characters a DXF layer name may have, and short enough to read in a layer list. */
export const SUBLAYER_NAME_MAX = 40;

/**
 * A name as one field of a layer name: diacritics folded to their base letter, upper case (CAD compares layer names without case, so
 * `Chair` and `CHAIR` must not be two layers), every run of anything but A-Z and 0-9 one `_` (the characters a layer name may not
 * hold, `<>/\":;?*|=` and the backtick, are among them, and so is the `-` that separates a layer name's fields), none at either end,
 * cut to `SUBLAYER_NAME_MAX`. The same name always gives the same field; two names that differ only in what is folded share a layer.
 * Empty when nothing is left (a name in letters outside Latin).
 */
export function sublayerName(raw: string): string {
  return raw.normalize('NFD').replace(/\p{M}+/gu, '').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, SUBLAYER_NAME_MAX).replace(/_+$/, '');
}

/** The names `cap` keeps of `counts` (a name, and how many elements carry it): all of them within the cap, else the most used, by name where equal, none that only one element has. */
export function keptSublayers(counts: ReadonlyMap<string, number>, cap = SUBLAYER_CAP): ReadonlySet<string> {
  if (counts.size <= cap) return new Set(counts.keys());
  const shared = [...counts].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return new Set(shared.slice(0, cap).map(([name]) => name));
}

const byStore = new WeakMap<IfcDataStore, ReadonlyMap<number, string>>();

/** The sublayer of each generic element of `store` that has one, by express id (see the header); read once per store. */
export function elementSublayersOf(store: IfcDataStore): ReadonlyMap<number, string> {
  const held = byStore.get(store);
  if (held) return held;
  const out = new Map<number, string>();
  const byType = store.entityIndex?.byType;
  if (byType) {
    // A curtain panel is on its curtain wall's layer, not on the generic one: it takes no name and no place under the cap.
    const panels = curtainPanelIdsOf(store);
    const ids = [...new Set(GENERIC_CLASSES.flatMap((c) => [...(byType.get(c.toUpperCase()) ?? [])]))].filter((id) => !panels.has(id)).sort((a, b) => a - b);
    // The table holds each element's Name; an ObjectType, or a type object's Name, it may not hold is read from the record, once.
    const onDemand = store.source?.length > 0;
    const typeNames = new Map<number, string>();
    const typeName = (id: number): string => {
      const typeId = store.relationships?.getRelated(id, RelationshipType.DefinesByType, 'inverse')[0];
      if (typeId === undefined) return '';
      let name = typeNames.get(typeId);
      if (name === undefined) typeNames.set(typeId, (name = sublayerName(store.entities.getName(typeId) || (onDemand ? extractEntityAttributesOnDemand(store, typeId).name : ''))));
      return name;
    };
    const objectType = (id: number): string => sublayerName(store.entities.getObjectType(id) || (onDemand ? extractEntityAttributesOnDemand(store, id).objectType : ''));
    const named = new Map<number, string>();
    const counts = new Map<string, number>();
    for (const id of ids) {
      const name = typeName(id) || objectType(id) || sublayerName(store.entities.getName(id));
      if (!name) continue;
      named.set(id, name);
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    const kept = keptSublayers(counts);
    for (const [id, name] of named) if (kept.has(name)) out.set(id, name);
  }
  byStore.set(store, out);
  return out;
}

/** What a sheet is drawn with for a DXF written as `wanted` (`sheetGraphics`' `dxf`): by element, each generic element of `store` with its sublayer. */
export function dxfSheetOptionsOf(wanted: DxfExportOptions, store?: IfcDataStore | null): DxfSheetOptions {
  const byElement = wanted.layers === 'element';
  const sublayers = byElement && store ? elementSublayersOf(store) : null;
  return { byElement, modelFrames: isModelUnits(wanted.units), ...(sublayers ? { sublayerOf: (id: number) => sublayers.get(id) } : {}) };
}
