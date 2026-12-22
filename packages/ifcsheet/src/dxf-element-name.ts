/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The elements a DXF by element splits by what they are called. A class that does not say what the thing is (an IfcBuildingElementProxy
 * is a stair nosing in one model and a parking bay in the next) put everything on one X-ELEM layer; such an element now goes on
 * `X-ELEM-<KEY>`, its hidden lines on `X-ELEM-<KEY>-HIDD`.
 *
 * The rule, the same for the app's sheets and the engine's (`elementLayerKeyReader` reads the model for both):
 * 1. The key is made from the first of these that leaves anything: the Name of the element's type (IfcRelDefinesByType), the element's
 *    ObjectType, the element's Name. A Name loses a trailing instance number first (`Bollard:1234`, `Proxy-12`, `Bench 3` are `Bollard`,
 *    `Proxy`, `Bench`), so that copies of one thing share a layer; a type's name and an ObjectType are taken whole.
 * 2. The text is folded to ASCII as every layer name is (`cadLayerName`: `ș` is `s`), upper-cased, and every run of anything but a
 *    letter or a digit becomes one `-`; `-` at either end is dropped. `NOTDEFINED`, `USERDEFINED`, `UNDEFINED` and `NONE` say nothing and
 *    are passed over.
 * 3. A key longer than `LAYER_KEY_MAX` is cut to that length, its last five characters a `-` and four hex digits of a hash of the whole
 *    key: two long names that begin alike stay two layers, and the same name gives the same layer in every file.
 * 4. An element none of the three names stays on plain X-ELEM.
 *
 * Only the classes of `NAMED_CLASSES` are split: a wall or a door stays on its class's layer whatever its type is called.
 */

import { RelationshipType } from '@ifc-lite/data';
import { extractEntityAttributesOnDemand, type IfcDataStore } from '@ifc-lite/parser';
import { cadLayerName } from './cad-layers.js';

/** The classes that do not say what the element is: split by name, on the generic layer (`GENERIC_LAYER`). A plate that is a curtain panel is not one of them (it goes on A-GLAZ-CURT first). */
export const NAMED_CLASSES: readonly string[] = ['IfcPlate', 'IfcPlateStandardCase', 'IfcBuildingElementProxy', 'IfcBuildingElementPart', 'IfcElementAssembly', 'IfcCivilElement', 'IfcFlowTerminal',
  'IfcFlowSegment', 'IfcFlowFitting', 'IfcFlowController', 'IfcEnergyConversionDevice', 'IfcDistributionElement'];

const NAMED = new Set(NAMED_CLASSES.map((c) => c.toUpperCase()));

/** Whether an element of this class is split by its name (`NAMED_CLASSES`), whatever the case the class is written in. */
export const splitsByName = (ifcType: string | undefined): boolean => ifcType !== undefined && NAMED.has(ifcType.toUpperCase());

/** The longest key: with `X-ELEM-` before it and `-HIDD` after, a layer name of 36 characters at most. */
export const LAYER_KEY_MAX = 24;

/** Values that say an attribute was left open. */
const SAYS_NOTHING = new Set(['NOTDEFINED', 'USERDEFINED', 'UNDEFINED', 'NONE']);

/** A Name without the instance number an authoring tool ends it with. */
const withoutInstanceNumber = (name: string): string => name.replace(/[\s:_#.-]+\d+\s*$/, '');

/** FNV-1a, 32 bits: small, and the same on every machine. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** One text as a key (rule 2 and 3), or undefined when nothing is left of it. */
function keyOf(text: string | null | undefined): string | undefined {
  if (!text) return undefined;
  const key = cadLayerName(text).toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (!key || SAYS_NOTHING.has(key)) return undefined;
  if (key.length <= LAYER_KEY_MAX) return key;
  const tail = (hash(key) & 0xffff).toString(16).toUpperCase().padStart(4, '0');
  return `${key.slice(0, LAYER_KEY_MAX - 5).replace(/-+$/, '')}-${tail}`;
}

/** What an element is called, for its layer: its type's name, else its ObjectType, else its Name (see the rule above); undefined when none says. */
export function elementLayerKey(names: { typeName?: string | null; objectType?: string | null; name?: string | null }): string | undefined {
  return keyOf(names.typeName) ?? keyOf(names.objectType) ?? keyOf(names.name ? withoutInstanceNumber(names.name) : names.name);
}

const readers = new WeakMap<IfcDataStore, (expressId: number) => string | undefined>();

/**
 * `elementLayerKey` of the elements of `store`, read once per element and store: what `DxfSheetOptions.layerKeyOf` takes, and what the
 * app's sheets read too, so both name a proxy's layer alike.
 */
export function elementLayerKeyReader(store: IfcDataStore): (expressId: number) => string | undefined {
  const held = readers.get(store);
  if (held) return held;
  const known = new Map<number, string | undefined>();
  const read = (id: number): string | undefined => {
    if (known.has(id)) return known.get(id);
    const typeId = store.relationships?.getRelated(id, RelationshipType.DefinesByType, 'inverse')[0];
    // The entity table keeps no ObjectType for an element with geometry (`columnar-parser.ts` adds it empty), and no store-wide getter
    // caches it: `EntityNode.objectType` (`@ifc-lite/query`) caches on the node, and reads the same way. So it is read from the
    // element's own record (`extractEntityAttributesOnDemand`: that one record, by its byte range), which is not to be called in a loop
    // over a model. Here it is called at most once per element and store (`known`), only for an element of a class split by name
    // (`elementPens` asks for no other) whose type gives no key, and only when a DXF by element is made: a model of N untyped proxies
    // costs N record reads on its first DXF, none after.
    const objectType = () => store.entities.getObjectType(id) || (store.source?.length > 0 && store.entityIndex ? extractEntityAttributesOnDemand(store, id).objectType : '');
    const key = elementLayerKey({ typeName: typeId === undefined ? undefined : store.entities.getName(typeId) }) ?? elementLayerKey({ objectType: objectType() }) ?? elementLayerKey({ name: store.entities.getName(id) });
    known.set(id, key);
    return key;
  };
  readers.set(store, read);
  return read;
}
