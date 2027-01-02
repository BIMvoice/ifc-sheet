/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What `sheetGraphics` reads of the models beside their meshes, when the meshes are several models' joined into one list
 * (`joined-models.ts`, #994). A drawing cut from that list carries joined ids, and no one parsed store knows them, so every read
 * here finds the model an id belongs to and asks that model's own store by its own id. With one model `sheetGraphics` reads the
 * model's store directly, as it always did, and nothing here is called but `modelOpenings`.
 *
 * As the app draws several models: a door two models hold, and a structure model's doors beside an architecture model's, draw
 * one symbol (`opening-owners.ts`); the plan symbols are read in each model and keyed by joined id (`loadedPlanSymbols` in the app).
 */

import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { inElementOrder } from '@ifc-lite/drawing-2d';
import type { MeshData } from '@ifc-lite/geometry';
import type { IfcDataStore } from '@ifc-lite/parser';
import { propertyValueReader } from './colour-scheme-read.js';
import { containerIndexOf, meshesOfView, type ContainerIndex } from './container-index.js';
import { curtainPanelTest } from './curtain-panel.js';
import type { DisciplineFacts } from './discipline-rule.js';
import { storeFactsReader, storeWallBearing } from './discipline-store-facts.js';
import type { DxfSheetOptions } from './dxf-export-options.js';
import { elementLayerKeyReader } from './dxf-element-name.js';
import type { ProjectView } from './document.js';
import { headlessMaterialOf, headlessPropertiesOf } from './headless-reads.js';
import { homeId, partIndexOfId, type JoinedModels, type ModelPart } from './joined-models.js';
import { DEFAULT_JOINERY_MAPPING } from './joinery-mapping.js';
import type { JoineryProject } from './joinery-schedule.js';
import { headlessMaterialSource, meshMaterialName } from './material-colour.js';
import type { MaterialSource } from './material-drawing.js';
import type { OpenedModel } from './model.js';
import { modelDisciplineOf } from './model-discipline.js';
import { openingsLeftOut, type OpeningSource } from './opening-owners.js';
import type { OpeningSymbol } from './opening-symbols.js';
import { planOpeningSymbols, viewOpeningSymbols } from './plan-openings.js';
import { readPlanSymbols, type PlanSymbol } from './plan-symbols.js';
import { roofIdsOf } from './roof-overhead.js';
import type { resolveViewGraphics } from './view-templates.js';

type Graphics = ReturnType<typeof resolveViewGraphics>;
/** A view that draws door and window symbols. */
type OpeningView = Extract<ProjectView, { kind: 'plan' | 'elevation' | 'section' }>;

/** One model as its doors and windows are read: its store, the building's meshes under its own ids, its containers, and the frame the meshes are in. */
export interface OpeningModel {
  dataStore: IfcDataStore;
  buildingMeshes: readonly MeshData[];
  containers: ContainerIndex | undefined;
  frame: OpenedModel['coordinateInfo'];
}

/**
 * The door and window symbols of `view` for one model, each with its GlobalId (which names its DXF block so the name survives a
 * model update, `openingPens`): a plan draws them from their symbols (swing, operation, configured type, custom block), an elevation
 * or section keeps its drawing and the symbols go over it (`elevation-openings.ts`). `drawing` carries the model's own ids.
 */
export function modelOpenings(model: OpeningModel, joinery: JoineryProject | undefined, view: OpeningView, drawing: Pick<Drawing2D, 'config' | 'lines'>, graphics: Graphics): OpeningSymbol[] {
  const sources = { live: { dataStore: model.dataStore, view: null }, project: joinery ?? { joineryTypes: [], joineryMapping: DEFAULT_JOINERY_MAPPING }, frame: model.frame };
  const meshes = meshesOfView(model.buildingMeshes, view.graphics, model.containers);
  const made = view.kind === 'plan' ? planOpeningSymbols(meshes, drawing.config.plane, sources, graphics, view.level) : viewOpeningSymbols(meshes, drawing.config.plane, drawing, sources, graphics);
  return made.map((s) => { const globalId = model.dataStore.entities?.getGlobalId(s.id); return globalId ? { ...s, globalId } : s; });
}

/** The reads of several models joined, by joined id. */
export interface JoinedReads {
  /** The terrain among the joined meshes, by element. */
  terrain: MeshData[];
  /** The containers of every model: an element's chain is read in its own model. */
  containers: ContainerIndex;
  isRoof: (mesh: MeshData) => boolean;
  /** What a discipline plan's rule reads of an element, in its own model. */
  factsOf(id: number): DisciplineFacts | null;
  /** Whether no wall of any of the models is stated load-bearing. */
  silentWallsBear(): boolean;
  /** Every model's plan symbols, keyed by joined id. */
  symbols(): Map<number, PlanSymbol>;
  /** The door and window symbols of `view`, of every model, by joined id; `buildingMeshes` are the joined building meshes the view is cut from. */
  openings(view: OpeningView, drawing: Pick<Drawing2D, 'config' | 'lines'>, graphics: Graphics, joinery: JoineryProject | undefined, buildingMeshes: readonly MeshData[]): OpeningSymbol[];
  /** A reader of `property` over every model, or null when the path is not one the headless reader resolves. */
  valueReader(property: string): ((id: number) => unknown) | null;
  globalIdOf(id: number): string | undefined;
  propertiesOf(id: number): Record<string, Record<string, unknown>>;
  materialOf(entityId: number, materialId: number): string | null;
  materialNameOf(mesh: Pick<MeshData, 'expressId' | 'materialId'>): string | null;
  materialSource: MaterialSource;
  /** What a DXF by element reads of an element (`sheetGraphic`'s last argument): its name, whether it is a curtain wall's panel, and what its layer is split by. */
  dxf: Required<Pick<DxfSheetOptions, 'nameOf' | 'curtainPanelOf' | 'layerKeyOf'>>;
}

/** `joined` as `sheetGraphics` reads it. `frame` is the one frame the models' meshes are in (the host's). */
export function joinedReads(joined: Pick<JoinedModels, 'parts' | 'terrain'>, frame: OpenedModel['coordinateInfo']): JoinedReads {
  const { parts } = joined;
  /** `read` in the model the joined `id` belongs to, with the id that model knows it by; `none` for an id of no model. */
  const inPart = <T>(id: number, none: T, read: (part: ModelPart, index: number, home: number) => T): T => {
    const index = partIndexOfId(parts, id);
    return index < 0 ? none : read(parts[index], index, homeId(parts[index], id));
  };
  const stores = parts.map((p) => p.model.dataStore);
  const indexes = stores.map((store) => containerIndexOf(store));
  const roofs: (ReadonlySet<number> | undefined)[] = [];
  const panels: ((id: number) => boolean)[] = [];
  let silent: boolean | undefined;
  const facts = stores.map((store) => storeFactsReader(store));
  const properties = stores.map((store) => headlessPropertiesOf(store));
  const materials = stores.map((store) => headlessMaterialOf(store));
  const sources = stores.map((store) => headlessMaterialSource(store));
  const disciplines = parts.map((p) => modelDisciplineOf(p.model.dataStore, p.name));
  // Each model's building meshes under its own ids, by element, as one model's are handed to its readers.
  const own = parts.map((p) => inElementOrder(p.model.buildingMeshes));
  const sourceOf = (id: number): OpeningSource | undefined => inPart<OpeningSource | undefined>(id, undefined, (part, index, home) => ({
    model: String(index), discipline: disciplines[index], order: index, globalId: part.model.dataStore.entities?.getGlobalId(home) || undefined,
  }));
  const containers: ContainerIndex = {
    known: new Set(indexes.flatMap((index) => [...index.known])),
    chainOf: (id) => inPart<ReturnType<ContainerIndex['chainOf']>>(id, [], (_part, index, home) => indexes[index].chainOf(home)),
  };
  return {
    terrain: inElementOrder([...joined.terrain]),
    containers,
    isRoof: (mesh) => inPart(mesh.expressId, false, (part, index, home) => (roofs[index] ??= roofIdsOf(part.model.dataStore)).has(home)),
    factsOf: (id) => inPart<DisciplineFacts | null>(id, null, (_part, index, home) => facts[index](home)),
    silentWallsBear: () => (silent ??= storeWallBearing(stores).bearing === 0),
    symbols() {
      const out = new Map<number, PlanSymbol>();
      for (const part of parts) {
        for (const symbol of readPlanSymbols(part.model.dataStore, frame).symbols.values()) {
          const id = symbol.expressId + part.idOffset;
          out.set(id, { ...symbol, expressId: id });
        }
      }
      return out;
    },
    openings(view, drawing, graphics, joinery, buildingMeshes) {
      const leftOut = openingsLeftOut(meshesOfView(buildingMeshes, view.graphics, containers), sourceOf, disciplines);
      return parts.flatMap((part, index) => {
        // An elevation or section asks which elements its drawing shows: the lines of this model, under its own ids. A plan reads none.
        const lines: Drawing2D['lines'] = view.kind === 'plan' ? [] : drawing.lines.flatMap((l) => (partIndexOfId(parts, l.entityId) === index ? [{ ...l, entityId: homeId(part, l.entityId) }] : []));
        const made = modelOpenings({ dataStore: part.model.dataStore, buildingMeshes: own[index], containers: indexes[index], frame }, joinery, view, { config: drawing.config, lines }, graphics);
        return made.flatMap((s) => (leftOut.has(s.id + part.idOffset) ? [] : [{ ...s, id: s.id + part.idOffset }]));
      });
    },
    valueReader(property) {
      const readers = stores.map((dataStore) => propertyValueReader({ dataStore, view: null }, property));
      if (readers.some((r) => r === null)) return null;
      return (id) => inPart<unknown>(id, undefined, (_part, index, home) => readers[index]?.(home));
    },
    globalIdOf: (id) => inPart<string | undefined>(id, undefined, (part, _index, home) => part.model.dataStore.entities.getGlobalId(home) || undefined),
    propertiesOf: (id) => inPart<Record<string, Record<string, unknown>>>(id, {}, (_part, index, home) => properties[index](home)),
    materialOf: (entityId, materialId) => inPart<string | null>(entityId, null, (part, index, home) => materials[index](home, homeId(part, materialId))),
    materialNameOf: (mesh) => inPart<string | null>(mesh.expressId, null, (part, _index, home) => meshMaterialName(part.model.dataStore, home, typeof mesh.materialId === 'number' ? homeId(part, mesh.materialId) : undefined)),
    materialSource: {
      nameOf: (p, naming) => inPart<string | null>(p.entityId, null, (part, index, home) => sources[index].nameOf({ ...p, entityId: home, ...(p.materialId !== undefined ? { materialId: homeId(part, p.materialId) } : {}) }, naming)),
      layers: () => null,
    },
    dxf: {
      nameOf: (id) => inPart<string | undefined>(id, undefined, (part, _index, home) => part.model.dataStore.entities.getName(home) || undefined),
      curtainPanelOf: (id) => inPart(id, false, (part, index, home) => (panels[index] ??= curtainPanelTest(part.model.dataStore))(home)),
      layerKeyOf: (id) => inPart<string | undefined>(id, undefined, (part, _index, home) => elementLayerKeyReader(part.model.dataStore)(home)),
    },
  };
}
