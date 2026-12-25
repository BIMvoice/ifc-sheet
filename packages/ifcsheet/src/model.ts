/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * An IFC model as the drawing-set engine reads it, opened without a browser:
 * the parser for the storeys, rooms and stairs, the wasm geometry engine for
 * the meshes the set is measured on and the drawings are cut from. The same
 * reads the web app makes from its stores (`project/model-levels.ts`,
 * `project/model-rooms.ts`), here over one parsed model.
 */

import { IfcTypeEnum, iterateEffectiveEntities, type SpatialNode } from '@ifc-lite/data';
import { GeometryProcessor, convertIfcxMeshes, type GeometryResult, type MeshData } from '@ifc-lite/geometry';
import { IfcParser, buildIfcxDataStore, detectFormat, extractLengthUnitScale, parseIfcx, unwrapIfcZipView, type IfcDataStore } from '@ifc-lite/parser';
import { totalYupOffset } from '@ifc-lite/geometry/world-frame';
import type { ModelExtent } from './drawing-set.js';
import type { ProjectLevel } from './document.js';
import { createEntityBoundsLookup, type BoundingBox3D } from './entity-bounds.js';
import { farElementLabel } from './framing.js';
import { buildingElementIds, drawnElementIds } from './building-ids.js';
import { holdsStepData } from './ifc-data.js';
import { fileDamageOf, type FileDamage } from './file-damage.js';
import { isTerrainMesh } from './contours.js';
import { predefinedTypeReader } from './terrain.js';
import { storeyFloor } from './storey-origin.js';
import { storeyBuildings } from './storey-buildings.js';
import { PROPOSAL_WALL_TYPES, type Footprint, type ProposalInput, type RoomFootprint } from './section-proposals.js';
import { namedStorey, type StoreyInput } from './view-defaults.js';
import { turnedFootprintLookup } from './plan-orientation.js';
import { buildingFrameOf } from './model-framing.js';
import { boxOfMeshes, mainBodyFrame, type MainBody } from './main-body.js';
import { buildingRotationOf } from './building-axis.js';
import { isPlaceholder, projectNameFromFile } from './title-block-sources.js';
import type { HeightRange } from './foundation-plan.js';

export interface OpenModelOptions {
  /**
   * Run the wasm geometry engine (default true). Without it the model has
   * storeys but no extent, so no set can be laid out; reading the storeys of
   * a model is all it is good for.
   */
  geometry?: boolean;
  /** Frame the views on everything the storeys contain, small far-away elements too (the project setting "include far-away elements in framing", `framing.ts`). Default false. */
  includeFarElements?: boolean;
  /** The model's file name: the project's name when the IfcProject has no usable Name or LongName (`projectNameOf`). */
  fileName?: string;
  /** The most bytes a model in an .ifczip may unpack to (default: the parser's 4 GiB). A server that limits what it opens sets it. */
  maxModelBytes?: number;
}

/** A small element the views are framed without, because it lies far from the building (`framing.ts`). */
export interface FarElementInfo {
  expressId: number;
  /** Its Name, else its class and GlobalId: what a message calls it. */
  label: string;
  /** Metres from the building (the frame without it). */
  distance: number;
}

/**
 * The project's name: the LongName, else the Name (an exporter's default or a blank is no name, `isPlaceholder`), else the file's
 * name without its extension; empty only when there is no file name either (an in-memory model).
 */
export function projectNameOf(names: readonly (string | undefined)[], fileName?: string): string {
  return names.find((n) => n && n.trim() && !isPlaceholder(n))?.trim() ?? projectNameFromFile(fileName);
}

/** A model opened by {@link openModel}. */
export interface OpenedModel {
  /** The IfcProject's LongName, else its Name (what the app's title block prints for the project by default), else empty. */
  projectName: string;
  /** Every building storey: name, IfcBuildingStorey.Elevation (metres) and GlobalId. */
  storeys: StoreyInput[];
  /** The meshes, in the viewer frame (metres, Y up); empty without geometry. */
  meshes: MeshData[];
  /** The meshes of the building (`storeyElementIds`: what the storeys contain and the parts aggregated under it, without the site around it, plus what the site or building contains on its footprint, `siteElementsInBuilding`; every element drawn when the storeys hold none, `drawnElementIds`): what the sheets' drawings are cut from. */
  buildingMeshes: MeshData[];
  /** The box of the building (the elements of `buildingMeshes`, without the small elements far from it, `farElements`) the set is measured on, or the model's main body (`mainBodyFrame`) when no storey holds any (`outsideStoreys`); `null` when there is nothing to draw. */
  extent: ModelExtent | null;
  /** No storey holds anything drawn (or there is none), so `buildingMeshes` are every element drawn and `extent` is the main body. Absent otherwise. */
  outsideStoreys?: true;
  /** Whether the geometry was read (`geometry` was not `false`): without it `extent` is `null` because nothing was measured, which says nothing about whether the model can be drawn. */
  geometryRead: boolean;
  /** The elements the extent leaves out, farthest first; they are still in `meshes`, `buildingMeshes` and the schedules. Empty with `includeFarElements`. */
  farElements: FarElementInfo[];
  /** Whether the model was opened with `includeFarElements`. */
  includeFarElements: boolean;
  /** How far down the building's foundations take a plan (`foundationBottomOf`: the footings' underside, a pile's head), over the meshes the extent is framed on (`buildingMeshes` without `farElements`), in the meshes' frame, metres; absent when it has none. The plans of the set's lowest level see down to it (#1031). */
  foundationBottom?: number;
  /** What the building's stairs and ramps stand between (`stairRangesOf`), read as `foundationBottom` is: the lowest plans see down to the steps at an entrance. */
  stairRanges?: HeightRange[];
  /** The rooms and stairs of `level` and the building's footprint, for the proposed sections; `null` without an extent. */
  proposalInput(level: ProjectLevel): ProposalInput | null;
  /** The parsed model, for reads the engine does not make itself. */
  dataStore: IfcDataStore;
  /** The render frame the meshes were made in (the offsets the geometry pass subtracted); absent without geometry or for IFCX. */
  coordinateInfo?: GeometryResult['coordinateInfo'];
  /** The file lost part of what it held (`file-damage.ts`): the model is what could still be read. Absent for a whole file. */
  damage?: FileDamage;
}

const footprint = (b: BoundingBox3D): Footprint => ({ min: { x: b.min.x, z: b.min.z }, max: { x: b.max.x, z: b.max.z } });

/** Every IfcSpace under `node`, however deep (spaces may sit in zones or sub-spaces). */
function spacesUnder(node: SpatialNode, out: SpatialNode[] = []): SpatialNode[] {
  for (const child of node.children) {
    if (child.type === IfcTypeEnum.IfcSpace) out.push(child);
    spacesUnder(child, out);
  }
  return out;
}

function findStoreys(node: SpatialNode, wanted: (id: number) => boolean, out: SpatialNode[] = []): SpatialNode[] {
  if (node.type === IfcTypeEnum.IfcBuildingStorey && wanted(node.expressId)) out.push(node);
  for (const child of node.children) findStoreys(child, wanted, out);
  return out;
}

/** The model's length unit in metres, the way the app reads it (`getIfcLengthUnitScale`). */
function lengthUnitScaleOf(ds: IfcDataStore): number {
  if (ds.lengthUnitScale !== undefined) return ds.lengthUnitScale;
  if (!ds.source?.length || !ds.entityIndex) return 1;
  return extractLengthUnitScale(ds.source, ds.entityIndex);
}

/**
 * The model's storeys as the app's level list reads them: every storey of the
 * spatial hierarchy, unsorted, each with its floor in the meshes' frame
 * (`floorY`) when its placement resolves, and the building it stands in, with
 * its footprint on the meshes (`storeyBuildings`, the file named `model`). `Elevation` alone is not the floor's
 * height: a model that keeps its real height in the site's placement (the
 * a second large model (6 sheets): RefElevation 131.2 m) is meshed at it, and a plan cut at
 * `elevation + 1.2` would pass below the whole building.
 */
function storeysOf(ds: IfcDataStore, meshes: MeshData[], frame: GeometryResult['coordinateInfo'] | undefined, model: string): StoreyInput[] {
  const hierarchy = ds.spatialHierarchy;
  if (!hierarchy) return [];
  const unit = lengthUnitScaleOf(ds);
  const buildings = storeyBuildings(ds, model, { meshes });
  return [...hierarchy.byStorey.keys()].map((id) => {
    const floor = storeyFloor(ds, id, unit, frame);
    const building = buildings.get(id);
    return {
      ...namedStorey(ds.entities.getName(id), hierarchy.storeyElevations.get(id) ?? 0),
      globalId: ds.entities.getGlobalId(id) || undefined,
      ...(floor ?? {}),
      ...(building !== undefined ? { building } : {}),
    };
  });
}

/**
 * The building's elements on `storeys` and on their footprint (`buildingElementIds`, the one reading the app's `buildingFraming`
 * shares). When none of them is drawn, every element the model draws (`drawnElementIds`), framed on the model's main body, as the
 * app's `setExtent` frames it: such a model had no extent and was refused as having no geometry, though it had some.
 */
function buildingOf(ds: IfcDataStore, storeys: readonly StoreyInput[], meshes: MeshData[], isTerrain: (m: MeshData) => boolean, bodyOf: () => MainBody): { ids: number[]; body?: MainBody } {
  const ids = buildingElementIds(ds, new Set(storeys.flatMap((s) => (s.globalId ? [s.globalId] : []))), { meshes });
  const onStoreys = new Set(ids);
  if (meshes.some((m) => onStoreys.has(m.expressId))) return { ids };
  const drawn = drawnElementIds(ds, meshes);
  // A terrain alone is drawn as contours on the one plan of a model with no storeys (`contourIntervalOf`); a storey's plan takes none.
  return drawn.length > 0 || (storeys.length === 0 && meshes.some(isTerrain)) ? { ids: drawn, body: bodyOf() } : { ids: [] };
}

/** The rooms and stairs of `level` and the building's footprint (`project/model-rooms.ts` reads the same from the app's stores). */
function proposalInputOf(ds: IfcDataStore, meshes: MeshData[], extent: ModelExtent | null, level: ProjectLevel): ProposalInput | null {
  const hierarchy = ds.spatialHierarchy;
  if (!extent || !hierarchy) return null;
  // A turned building is measured in its square frame, so the cuts run along its walls (`ProposalInput.turn`).
  const turn = extent.square?.turn ?? 0;
  const boundsOf = createEntityBoundsLookup(meshes);
  const turned = turn ? turnedFootprintLookup(meshes, turn) : null;
  const footprintOf = (id: number): Footprint | null => {
    if (turned) return turned(id);
    const b = boundsOf(id);
    return b ? footprint(b) : null;
  };
  const wanted = new Set(level.storeyGlobalIds);
  const storeys = findStoreys(hierarchy.project, (id) => wanted.has(ds.entities.getGlobalId(id) ?? ''));
  const storeyIds = new Set(storeys.map((n) => n.expressId));
  const rooms: RoomFootprint[] = [];
  for (const storey of storeys) {
    for (const space of spacesUnder(storey)) {
      const b = footprintOf(space.expressId);
      if (b) rooms.push({ id: ds.entities.getGlobalId(space.expressId) || `#${space.expressId}`, storey: storey.longName || storey.name || undefined, name: space.longName || space.name || `Room ${space.expressId}`, ...b });
    }
  }
  const stairs: Footprint[] = [];
  for (const { expressId } of iterateEffectiveEntities(ds, null, ['IFCSTAIR', 'IFCSTAIRFLIGHT'])) {
    const storey = hierarchy.elementToStorey.get(expressId) ?? null;
    if (storey === null || !storeyIds.has(storey)) continue;
    const b = footprintOf(expressId);
    if (b) stairs.push(b);
  }
  const walls: Footprint[] = [];
  for (const { expressId } of iterateEffectiveEntities(ds, null, PROPOSAL_WALL_TYPES)) {
    const storey = hierarchy.elementToStorey.get(expressId) ?? null;
    if (storey === null || !storeyIds.has(storey)) continue;
    const b = footprintOf(expressId);
    if (b) walls.push(b);
  }
  const sq = turn ? extent.square : undefined;
  const building: Footprint = sq ? { min: { x: sq.min.x, z: sq.min.y }, max: { x: sq.max.x, z: sq.max.y } } : { min: { x: extent.min.x, z: extent.min.z }, max: { x: extent.max.x, z: extent.max.z } };
  return { building, rooms, stairs, walls, ...(turn ? { turn } : {}) };
}

/** A file the engine will not read, with the one sentence that says why. The commands print `message` as it is. */
export class ModelRefusal extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ModelRefusal';
  }
}

/** A file with nothing to read in it: empty, not STEP or IFCX, or a STEP header with no entity. */
export class NoIfcData extends ModelRefusal {
  constructor(fileName?: string) {
    super(`${fileName ?? 'the file'} could not be read: it holds no IFC data.`);
    this.name = 'NoIfcData';
  }
}

/**
 * The format of a model by its content, never by its file name: `ifcx` for an IFC5 JSON document (a JSON object,
 * `detectFormat`'s rule; the reader then checks its `header.ifcxVersion`), `ifc` for everything else, which the STEP
 * reader takes as it always did. A STEP file named `.ifcx` is read as STEP, an IFCX saved as `.json` as IFCX.
 */
export function modelFormatOf(bytes: Uint8Array): 'ifcx' | 'ifc' {
  const head = bytes.subarray(0, Math.min(bytes.byteLength, 100));
  const start = new TextDecoder().decode(head).replace(/^\uFEFF/, '').trim();
  if (start.startsWith('{')) return 'ifcx';
  return detectFormat(head.buffer.slice(head.byteOffset, head.byteOffset + head.byteLength) as ArrayBuffer) === 'ifcx' ? 'ifcx' : 'ifc';
}

/**
 * An IFCX model through the readers the app loads it with (`parseIfcx`, `buildIfcxDataStore`, `convertIfcxMeshes`):
 * its meshes come with the file, so there is no geometry engine to run. An IFCX without geometry of its own (an
 * overlay on another layer) has nothing to lay a drawing set out on, and is refused as such.
 */
async function readIfcx(buffer: ArrayBuffer): Promise<{ ds: IfcDataStore; meshes: MeshData[] }> {
  let parsed: Awaited<ReturnType<typeof parseIfcx>>;
  try {
    parsed = await parseIfcx(buffer);
  } catch (error) {
    throw new ModelRefusal(`this file is JSON but not an IFCX model (${(error as Error).message.replace(/^Invalid IFCX file: /, '')})`);
  }
  const meshes = convertIfcxMeshes(parsed.meshes);
  if (meshes.length === 0 && (parsed.pointClouds?.length ?? 0) === 0 && parsed.entityCount > 0) {
    throw new ModelRefusal('this IFCX file carries no geometry of its own (an overlay on another layer), so there is nothing to lay a drawing set out on');
  }
  return { ds: buildIfcxDataStore(parsed, buffer), meshes };
}

/**
 * Open an IFC or IFCX model from its bytes, or from an .ifczip holding one (the format is read from the content, `modelFormatOf`): parse it and,
 * for IFC unless asked not to, mesh it with the wasm geometry engine. An IFCX model brings its meshes. In Node the
 * engine reads its `.wasm` from the `@ifc-lite/wasm` package on disk.
 */
export async function openModel(bytes: Uint8Array, options: OpenModelOptions = {}): Promise<OpenedModel> {
  // An .ifczip is read as the model it holds, as the app opens one (`useIfcLoader`); it was refused as holding no IFC data.
  const model = await unwrapIfcZipView(bytes, options.maxModelBytes).catch((error: unknown) => { throw new ModelRefusal((error as Error).message); });
  // The parser keeps the buffer it is given; the caller's bytes stay the caller's.
  const buffer = model === bytes.buffer ? model.slice(0) : model;
  const plain = new Uint8Array(buffer);
  let ds: IfcDataStore;
  let meshes: MeshData[] = [];
  let frame: GeometryResult['coordinateInfo'] | undefined;
  if (modelFormatOf(plain) === 'ifcx') {
    const ifcx = await readIfcx(buffer);
    ds = ifcx.ds;
    if (options.geometry !== false) meshes = ifcx.meshes;
  } else {
    if (!holdsStepData(plain)) throw new NoIfcData(options.fileName);
    ds = await new IfcParser().parseColumnar(buffer);
    if (options.geometry !== false) {
      const processor = new GeometryProcessor();
      try {
        await processor.init();
        const result = await processor.process(new Uint8Array(buffer));
        meshes = result.meshes;
        frame = result.coordinateInfo;
      } finally {
        processor.dispose();
      }
    }
  }
  const damage = fileDamageOf(ds);
  return { ...modelOfStores(ds, meshes, frame, options), ...(damage ? { damage } : {}) };
}

/**
 * A model that is already parsed and meshed, as `openModel` hands it on: its storeys, the building's meshes and the extent the set is
 * measured on, read from `ds` and `meshes` by the one reading. `openModel` ends here, and the app's drawing check starts here from
 * its own stores (#994), so the two lay a set out on the same extent. `meshes` are in the frame `frame` says (absent for IFCX).
 */
export function modelOfStores(ds: IfcDataStore, meshes: MeshData[], frame: GeometryResult['coordinateInfo'] | undefined, options: OpenModelOptions = {}): OpenedModel {
  const storeys = storeysOf(ds, meshes, frame, options.fileName ?? '');
  const includeFarElements = options.includeFarElements === true;
  const typeOf = predefinedTypeReader(ds);
  const isTerrain = (m: MeshData) => isTerrainMesh(m, typeOf);
  const { ids, body } = buildingOf(ds, storeys, meshes, isTerrain, () => mainBodyFrame(meshes, {
    whole: frame?.shiftedBounds ?? boxOfMeshes(meshes), offset: totalYupOffset(frame), rotation: buildingRotationOf(frame?.buildingRotation, meshes), includeFar: includeFarElements,
  }));
  // The extent, the building's meshes and the foundations' depth by the one rule several models joined are framed by too (`model-framing.ts`).
  const { extent, far, buildingMeshes, foundationBottom, stairRanges } = buildingFrameOf(meshes, ids, { includeFar: includeFarElements, rotation: frame?.buildingRotation, isTerrain, ...(body ? { body } : {}) });
  const farElements = far.map((f): FarElementInfo => ({
    expressId: f.key,
    label: farElementLabel({ name: ds.entities.getName(f.key), type: ds.entities.getTypeName(f.key), globalId: ds.entities.getGlobalId(f.key) }),
    distance: f.distance,
  }));
  const project = ds.spatialHierarchy?.project;
  return {
    // An exporter's default ("Project Number") is not a name: the set is named by the next source (`isPlaceholder`).
    projectName: projectNameOf([project?.longName, project?.name], options.fileName),
    storeys,
    meshes,
    buildingMeshes,
    extent,
    ...(body ? { outsideStoreys: true as const } : {}),
    geometryRead: options.geometry !== false,
    farElements,
    includeFarElements,
    ...(foundationBottom !== undefined ? { foundationBottom } : {}),
    ...(stairRanges ? { stairRanges } : {}),
    proposalInput: (level) => proposalInputOf(ds, meshes, extent, level),
    dataStore: ds,
    ...(frame ? { coordinateInfo: frame } : {}),
  };
}
