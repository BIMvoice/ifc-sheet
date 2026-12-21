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
 * names the most elements share are kept first, the places left go to the other names in order of name (`keptSublayers`), and the rest
 * stay on the plain generic layer.
 *
 * The names are read through `SublayerReads`. The engine reads them from the file as it was loaded, once per model (`elementSublayersOf`),
 * so every sheet and every file of a set names them alike; the app reads them through its edit overlay (`sublayersFrom` with its own
 * reads), so a proxy renamed or retyped in the session moves to the layer of its new name. A Name comes from the entity table. An
 * ObjectType the table does not hold is read from the element's record through the store's one entity reader, once per element and
 * model, and only for an element whose type gave no name.
 */

import { RelationshipType } from '@ifc-lite/data';
import { extractRootAttributesFromEntity, type IfcDataStore } from '@ifc-lite/parser';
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
 * The fields the generic layer's own rules put after its name (`elementLayerRules`: hidden lines on `X-ELEM-HIDD`). A sublayer that
 * spells one of them takes a `_` after it, so a type named "Hidd" is on `X-ELEM-HIDD_`, not on the generic layer's hidden-line layer.
 */
export const RESERVED_SUBLAYERS: readonly string[] = ['HIDD'];

/**
 * A name as one field of a layer name: diacritics folded to their base letter, upper case (CAD compares layer names without case, so
 * `Chair` and `CHAIR` must not be two layers), every run of anything but A-Z and 0-9 one `_` (the characters a layer name may not
 * hold, `<>/\":;?*|=` and the backtick, are among them, and so is the `-` that separates a layer name's fields), none at either end,
 * cut to `SUBLAYER_NAME_MAX`; a name that is one of `RESERVED_SUBLAYERS` gets a `_` after it. The same name always gives the same
 * field; two names that differ only in what is folded share a layer. Empty when nothing is left (a name in letters outside Latin).
 */
export function sublayerName(raw: string): string {
  const name = raw.normalize('NFD').replace(/\p{M}+/gu, '').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, SUBLAYER_NAME_MAX).replace(/_+$/, '');
  return RESERVED_SUBLAYERS.includes(name) ? `${name}_` : name;
}

/**
 * The names `cap` keeps of `counts` (a name, and how many elements carry it): all of them within the cap, else the first `cap` by how
 * many elements share the name, by name where equal. A name more elements share is never dropped for one fewer share, so the shared
 * names stay whatever the count of single ones, and one more name in the model costs at most one layer.
 */
export function keptSublayers(counts: ReadonlyMap<string, number>, cap = SUBLAYER_CAP): ReadonlySet<string> {
  if (counts.size <= cap) return new Set(counts.keys());
  const ranked = [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return new Set(ranked.slice(0, cap).map(([name]) => name));
}

/** What the sublayer rule reads of a model: the file as loaded (`fileSublayerReads`), or the app's model through its edits. */
export interface SublayerReads {
  /** The element's type object (IfcRelDefinesByType), if it has one. */
  typeOf(id: number): number | undefined;
  /** The Name of an element or of a type object; '' when it has none. */
  nameOf(id: number): string;
  /** The element's ObjectType; '' when it has none. Asked only for an element whose type gave no name. */
  objectTypeOf(id: number): string;
}

const readsByStore = new WeakMap<IfcDataStore, SublayerReads>();

/** `store` as the file was loaded. One per store: an ObjectType read from an element's record is kept, so it is read once however often the rule runs. */
export function fileSublayerReads(store: IfcDataStore): SublayerReads {
  const held = readsByStore.get(store);
  if (held) return held;
  const fromRecord = store.source?.length > 0;
  const objectTypes = new Map<number, string>();
  const reads: SublayerReads = {
    typeOf: (id) => store.relationships?.getRelated(id, RelationshipType.DefinesByType, 'inverse')[0],
    nameOf: (id) => store.entities.getName(id) || '',
    objectTypeOf(id) {
      const inTable = store.entities.getObjectType(id);
      if (inTable || !fromRecord) return inTable || '';
      let value = objectTypes.get(id);
      if (value === undefined) {
        // The table holds no ObjectType for an element: its record, through the store's own entity reader (as the query layer's EntityNode reads it).
        const entity = store.getEntity(id);
        objectTypes.set(id, (value = entity ? extractRootAttributesFromEntity(entity).objectType : ''));
      }
      return value;
    },
  };
  readsByStore.set(store, reads);
  return reads;
}

/** The generic elements of `store` as loaded, by express id: every element of `GENERIC_CLASSES` but the curtain panels, which are on their curtain wall's layer and take no name and no place under the cap. */
export function genericElementIds(store: IfcDataStore): number[] {
  const byType = store.entityIndex?.byType;
  if (!byType) return [];
  const panels = curtainPanelIdsOf(store);
  return [...new Set(GENERIC_CLASSES.flatMap((c) => [...(byType.get(c.toUpperCase()) ?? [])]))].filter((id) => !panels.has(id));
}

/** The sublayer of each of the generic elements `ids` that has one, by id, as `reads` names them (see the header). The same for any order of `ids`. */
export function sublayersFrom(ids: Iterable<number>, reads: SublayerReads): ReadonlyMap<number, string> {
  const typeNames = new Map<number, string>();
  const typeName = (id: number): string => {
    const typeId = reads.typeOf(id);
    if (typeId === undefined) return '';
    let name = typeNames.get(typeId);
    if (name === undefined) typeNames.set(typeId, (name = sublayerName(reads.nameOf(typeId))));
    return name;
  };
  const named = new Map<number, string>();
  const counts = new Map<string, number>();
  for (const id of [...new Set(ids)].sort((a, b) => a - b)) {
    const name = typeName(id) || sublayerName(reads.objectTypeOf(id)) || sublayerName(reads.nameOf(id));
    if (!name) continue;
    named.set(id, name);
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const kept = keptSublayers(counts);
  const out = new Map<number, string>();
  for (const [id, name] of named) if (kept.has(name)) out.set(id, name);
  return out;
}

const byStore = new WeakMap<IfcDataStore, ReadonlyMap<number, string>>();

/** The sublayer of each generic element of `store` that has one, by express id, from the file as loaded (see the header); read once per store. */
export function elementSublayersOf(store: IfcDataStore): ReadonlyMap<number, string> {
  let held = byStore.get(store);
  if (!held) byStore.set(store, (held = sublayersFrom(genericElementIds(store), fileSublayerReads(store))));
  return held;
}

/** What a sheet is drawn with for a DXF written as `wanted` (`sheetGraphics`' `dxf`): by element, each generic element of `store` with its sublayer. */
export function dxfSheetOptionsOf(wanted: DxfExportOptions, store?: IfcDataStore | null): DxfSheetOptions {
  const byElement = wanted.layers === 'element';
  const sublayers = byElement && store ? elementSublayersOf(store) : null;
  return { byElement, modelFrames: isModelUnits(wanted.units), ...(sublayers ? { sublayerOf: (id: number) => sublayers.get(id) } : {}) };
}
