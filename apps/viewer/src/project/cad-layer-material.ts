/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The material a drawn element is matched on by the CAD layer standard
 * (`cad-layers.ts`), read from the loaded models:
 * - a cut band (`materialId` given): that IfcMaterial's name;
 * - an element associated with one IfcMaterial: its name;
 * - an element with a layer set: the material of its thickest layer;
 * the association is the element's own, else its type's. Constituent sets and
 * material lists are not read: such elements match on class only.
 *
 * Built once per model and edit (the association lists are scanned once, not
 * per element), and only when the project has CAD layer rules.
 */

import { extractPropertiesOnDemand, type IfcDataStore } from '@ifc-lite/parser';
import { elementProperties } from '@bimvoice/ifcsheet';
import { GENERIC_CLASSES, curtainPanelIdsOf, elementSublayersOf, fileSublayerReads, isExternalOf, sublayersFrom } from '@bimvoice/ifcsheet/dxf';
import { iterateEffectiveEntityIds } from '@ifc-lite/mutations';
import { useViewerStore } from '@/store';
import { effectiveListStringAttribute } from '@/lib/lists/effective-provider-entities';
import { layerSetBehind, liveConforms, liveRelatedLists, readLayerSet, type LiveModel } from '@/lib/commands/modeling/authored-kinds';
import type { CadPenContext } from '@/components/viewer/sheets/viewport-pens';
import { modelOf } from './material-resolver';
import { ifcMaterialName } from './materials';
import type { CadLayerRule } from './cad-layers';

interface Tables { version: number; assoc: Map<number, number>; byType: Map<number, number>; names: Map<number, string | null> }

const cache = new WeakMap<IfcDataStore, Tables>();

function tablesOf(model: LiveModel): Tables {
  const version = useViewerStore.getState().mutationVersion;
  const hit = cache.get(model.dataStore);
  if (hit && hit.version === version) return hit;
  const byRelated = (rel: 'IfcRelAssociatesMaterial' | 'IfcRelDefinesByType') => new Map(
    liveRelatedLists(model, rel).flatMap((r) => (r.relatingId === undefined ? [] : r.relatedIds.map((id) => [id, r.relatingId as number] as const))),
  );
  const fresh: Tables = { version, assoc: byRelated('IfcRelAssociatesMaterial'), byType: byRelated('IfcRelDefinesByType'), names: new Map() };
  cache.set(model.dataStore, fresh);
  return fresh;
}

function elementMaterial(model: LiveModel, expressId: number): string | null {
  const t = tablesOf(model);
  const typeId = t.byType.get(expressId);
  const relating = t.assoc.get(expressId) ?? (typeId === undefined ? undefined : t.assoc.get(typeId));
  if (relating === undefined) return null;
  if (liveConforms(model, relating, 'IfcMaterial')) return ifcMaterialName(model.dataStore, model.view, relating);
  const setId = layerSetBehind(model, relating);
  const layers = setId === null ? null : readLayerSet(model, setId);
  const main = layers?.filter((l) => l.materialId !== null).reduce<{ materialId: number | null; thickness: number } | null>((best, l) => (!best || l.thickness > best.thickness ? l : best), null);
  return main?.materialId == null ? null : ifcMaterialName(model.dataStore, model.view, main.materialId);
}

const GENERIC_STEP_CLASSES = GENERIC_CLASSES.map((c) => c.toUpperCase());
const sublayerCache = new WeakMap<IfcDataStore, { version: number; view: LiveModel['view']; sublayers: ReadonlyMap<number, string> }>();

/**
 * The sublayer of each generic element of a loaded model, by the engine's one rule (`sublayersFrom`), read as the app's lists read a
 * model: through the edit overlay. A proxy renamed, given an ObjectType or another type, or made in the session is on the layer of
 * what it is now, and one deleted or given another class takes no place under the cap. A model with no edits is the engine's own
 * reading of the file (`elementSublayersOf`). Built once per model and edit.
 */
function liveSublayers(model: LiveModel): ReadonlyMap<number, string> {
  const { dataStore, view } = model;
  if (!view?.hasChanges()) return elementSublayersOf(dataStore);
  const version = useViewerStore.getState().mutationVersion;
  const hit = sublayerCache.get(dataStore);
  if (hit && hit.version === version && hit.view === view) return hit.sublayers;
  const file = fileSublayerReads(dataStore);
  const panels = curtainPanelIdsOf(dataStore);
  const types = tablesOf(model).byType;
  const ids = Array.from(iterateEffectiveEntityIds(dataStore, view, GENERIC_STEP_CLASSES), (e) => e.expressId).filter((id) => !panels.has(id));
  const sublayers = sublayersFrom(ids, {
    typeOf: (id) => types.get(id),
    nameOf: (id) => effectiveListStringAttribute(dataStore, view, id, 'Name', () => file.nameOf(id)),
    objectTypeOf: (id) => effectiveListStringAttribute(dataStore, view, id, 'ObjectType', () => file.objectTypeOf(id)),
  });
  sublayerCache.set(dataStore, { version, view, sublayers });
  return sublayers;
}

/** The CAD layer standard's view of the loaded models, or undefined when there are no rules (pens stay unsplit). */
export function cadPenContext(rules: readonly CadLayerRule[] | undefined): CadPenContext | undefined {
  if (!rules?.length) return undefined;
  const external = new Map<number, boolean | undefined>();
  return {
    // The element's IsExternal, else what its name says (`isExternalOf`): the element layer standard splits walls by it (#831).
    externalOf(entityId) {
      if (external.has(entityId)) return external.get(entityId);
      const m = modelOf(entityId);
      let value: boolean | undefined;
      if (m) {
        try {
          value = isExternalOf(elementProperties(extractPropertiesOnDemand(m.dataStore, m.expressId)), m.dataStore.entities.getName(m.expressId) || undefined);
        } catch (error) {
          console.warn('IsExternal of an element could not be read', error);
        }
      }
      external.set(entityId, value);
      return value;
    },
    // A plate goes on A-GLAZ-CURT only when it is a curtain panel, by the engine's one rule (`curtainPanelIdsOf`).
    curtainPanelOf(entityId) {
      const m = modelOf(entityId);
      return !!m && curtainPanelIdsOf(m.dataStore).has(m.expressId);
    },
    // A proxy's sublayer of the generic layer, by the engine's one rule, through the edit overlay (`liveSublayers`); read only for a standard that has such a layer.
    ...(rules.some((r) => r.sublayerBase) ? {
      sublayerOf(entityId: number) {
        const m = modelOf(entityId);
        return m ? liveSublayers(m).get(m.expressId) : undefined;
      },
    } : {}),
    materialOf(entityId, materialId) {
      const m = modelOf(entityId);
      if (!m) return null;
      if (materialId !== undefined) return ifcMaterialName(m.dataStore, m.view, materialId);
      const t = tablesOf(m);
      if (!t.names.has(entityId)) t.names.set(entityId, elementMaterial(m, m.expressId));
      return t.names.get(entityId) ?? null;
    },
  };
}
