/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What a DXF is written for (#831): a print (the default, today's file: layers by pen, paper millimetres) or a CAD working file, with two
 * independent choices.
 * - Layers: `pen` (CUT, SEEN, HIDDEN...) or `element` (AIA-style names from the IFC class: A-WALL-EXTR, A-WALL-INTR, A-DOOR, A-GLAZ...,
 *   the door symbols on A-DOOR-SYMB and the window symbols on A-GLAZ-SYMB, and A-ANNO-DIMS for dimensions). The element names are an ordinary CAD layer standard (`elementLayerRules`), so a project's own rules, when it
 *   has any, still win over them. A proxy, or another element whose class does not say what it is, is on X-ELEM-<what it is> (`dxf-element-sublayers.ts`).
 *   What has no element but is known for what it is (the frame, the title block, the view titles, a legend, a grid, a membrane, a hatch
 *   or a symbol no element owns) is on a layer named for that (`dxf-unowned-layers.ts`: A-ANNO-TTLB, A-ANNO-TITL, A-GRID, ...). Only a
 *   line or a cut face the drawing has no element for keeps its pen layer (CUT, SEEN, HIDDEN, FILL), and nothing is written on layer 0.
 * - Units: `paper` (millimetres on the sheet) or `model` (each viewport's drawing at its true size, in metres, at its model coordinates; the
 *   sheet's frame, title block and notes are left out, they are not the building).
 * One module for the app's DXF button and `ifcsheet build --dxf`.
 */

import type { Point2D } from '@ifc-lite/drawing-2d';
import type { CadLayerRule } from './cad-layers.js';
import { REFERENCE_LAYER } from './cross-ref/reference-layer.js';
import { DEFAULT_DRAFT_LAYER } from './default-draft-layer.js';
import { unownedLayerRules } from './dxf-unowned-layers.js';

export type DxfLayerScheme = 'pen' | 'element';
/** `paper`: the sheet in millimetres. `model`: each view at its model size in metres; `model-mm`: the same in millimetres (#1078). */
export type DxfUnits = 'paper' | 'model' | 'model-mm';

export interface DxfExportOptions {
  layers: DxfLayerScheme;
  units: DxfUnits;
}

export const DEFAULT_DXF_EXPORT: DxfExportOptions = { layers: 'pen', units: 'paper' };

export const DXF_LAYER_SCHEMES: readonly DxfLayerScheme[] = ['pen', 'element'];
export const DXF_UNITS: readonly DxfUnits[] = ['paper', 'model', 'model-mm'];

/** Whether a DXF is a CAD working file: each view at its model size, not the sheet. */
export const isModelUnits = (units: DxfUnits | undefined): boolean => units === 'model' || units === 'model-mm';

/** Drawing units per metre of a working file: 1 in metres, 1000 in millimetres (#1078). */
export const modelUnitsPerMetre = (units: DxfUnits | undefined): number => (units === 'model-mm' ? 1000 : 1);

/**
 * IFC class (without the type-predefined suffix) to its AIA-style layer (US National CAD Standard names); walls are split by `IsExternal`
 * first. A class that names its discipline goes on that discipline's layer (a footing on S-FNDN, a lift on A-FLOR-EVTR, the site's terrain on C-TOPO); one that does not
 * (a proxy, a part, an assembly, a generic flow terminal or segment, a civil element) goes on the generic GENERIC_LAYER, not on a guessed
 * one. An IfcPlate is not a curtain panel by definition (its PredefinedType says CURTAIN_PANEL or SHEET, and a steel plate is a SHEET):
 * a plate goes on A-GLAZ-CURT only when it is a curtain panel (`curtainPanelIdsOf`: CURTAIN_PANEL, or aggregated into an IfcCurtainWall),
 * and on the generic layer otherwise.
 */
const ELEMENT_LAYERS: readonly [string, string[]][] = [
  ['A-DOOR', ['IfcDoor', 'IfcDoorStandardCase']],
  ['A-GLAZ', ['IfcWindow', 'IfcWindowStandardCase']],
  ['A-GLAZ-CURT', ['IfcCurtainWall']],
  ['A-FLOR-STRS', ['IfcStair', 'IfcStairFlight']],
  ['A-FLOR-HRAL', ['IfcRailing']],
  ['A-FLOR-EVTR', ['IfcTransportElement']],
  ['A-FLOR', ['IfcSlab', 'IfcSlabStandardCase', 'IfcSlabElementedCase']],
  ['A-ROOF', ['IfcRoof']],
  ['A-COLS', ['IfcColumn', 'IfcColumnStandardCase']],
  ['A-BEAM', ['IfcBeam', 'IfcBeamStandardCase', 'IfcMember', 'IfcMemberStandardCase']],
  ['A-FLOR-FNSH', ['IfcCovering']],
  ['A-FURN', ['IfcFurnishingElement', 'IfcFurniture']],
  ['A-AREA', ['IfcSpace']],
  ['S-FNDN', ['IfcFooting']],
  ['C-TOPO', ['IfcSite']],
];

/** The layer of an element whose class does not say its discipline: X is the standard's "other disciplines". */
export const GENERIC_LAYER = 'X-ELEM';
const PLATES = ['IfcPlate', 'IfcPlateStandardCase'];
/** The classes on the generic layer: each element of one is on a sublayer named for what it is (`elementSublayersOf`). */
export const GENERIC_CLASSES: readonly string[] = [...PLATES, 'IfcBuildingElementProxy', 'IfcBuildingElementPart', 'IfcElementAssembly', 'IfcCivilElement', 'IfcFlowTerminal', 'IfcFlowSegment', 'IfcFlowFitting',
  'IfcFlowController', 'IfcEnergyConversionDevice', 'IfcDistributionElement'];

const WALLS = ['IfcWall', 'IfcWallStandardCase', 'IfcWallElementedCase'];

/** The element layer standard: a table of CAD layer rules (`cad-layers.ts`), the first match winning. A new array on every call. */
export function elementLayerRules(): CadLayerRule[] {
  const one = (id: string, layer: string, more: Partial<CadLayerRule>): CadLayerRule => ({ id: `aia-${id}`, layer, ...more });
  // An element's hidden lines go on its layer's `-HIDD` twin (the standard's minor code for hidden lines), just above its own rule: on
  // one layer with the cut and seen lines, the layer took the pen of whichever came first, the dashed hidden pen (hidden lines are
  // written first), and every cut and seen line then carried its own line type and weight (28 to 77% of a set's entities, 2026-12-18).
  const rule = (id: string, layer: string, more: Partial<CadLayerRule>): CadLayerRule[] => [
    one(`${id}-hidd`, `${layer}-HIDD`, { ...more, source: 'HIDDEN' }),
    one(id, layer, more),
  ];
  return [
    ...rule('wall-extr', 'A-WALL-EXTR', { ifcClasses: WALLS, external: true }),
    ...rule('wall-intr', 'A-WALL-INTR', { ifcClasses: WALLS, external: false }),
    ...rule('wall', 'A-WALL', { ifcClasses: WALLS }),
    // The plan's door and window symbols, each kind on its own layer (#831); before the class layers, which they would otherwise match.
    one('door-symb', 'A-DOOR-SYMB', { source: 'SYMBOLS', ifcClasses: ['IfcDoor', 'IfcDoorStandardCase'] }),
    one('glaz-symb', 'A-GLAZ-SYMB', { source: 'SYMBOLS', ifcClasses: ['IfcWindow', 'IfcWindowStandardCase'] }),
    // A plate that is a curtain panel goes with its curtain wall; any other plate is on the generic layer.
    ...rule('glaz-curt-panel', 'A-GLAZ-CURT', { ifcClasses: PLATES, curtainPanel: true }),
    ...ELEMENT_LAYERS.flatMap(([layer, classes]) => rule(layer.toLowerCase(), layer, { ifcClasses: classes })),
    // A proxy, and any other class that does not say what it is, on the generic layer's sublayer for what it is (`sublayerBase`).
    ...rule('generic', GENERIC_LAYER, { ifcClasses: [...GENERIC_CLASSES], sublayerBase: GENERIC_LAYER }),
    // The section and elevation marks (their own drafting layer, `REFERENCE_LAYER`; before the text rule their letters would otherwise
    // match), and the drafted annotations. A symbol no class names is not a door's: it has a layer of its own, below.
    one('anno-symb', 'A-ANNO-SYMB', { source: REFERENCE_LAYER.name }),
    one('dims', 'A-ANNO-DIMS', { kind: 'dimension' }),
    one('text', 'A-ANNO-TEXT', { kind: 'text' }),
    one('patt', 'A-ANNO-PATT', { kind: 'hatch' }),
    // What is drafted on the app's layer "0" and is none of the above (a line, a circle, a symbol, a grid line): in a CAD file layer 0
    // is the one layer nothing should be drawn on, so it goes with the other drafted marks.
    one('anno-0', 'A-ANNO-SYMB', { source: DEFAULT_DRAFT_LAYER.name }),
    // What no element, kind or mark above claimed, by the tag of the pen that draws it: the frame, the title block, the view titles, a
    // legend, a grid, a hatch no element owns. Last, so an element's hatch or symbol stays on its element's layer; a pen's tag only, so
    // a drafting layer or an underlay layer of the same name keeps it.
    ...unownedLayerRules(),
  ];
}

/** The CAD layer standard a DXF is written through: the project's own when it has rules, else the element standard when asked for, else none. */
export function dxfCadRules(project: readonly CadLayerRule[] | undefined, layers: DxfLayerScheme): readonly CadLayerRule[] {
  if (project?.length) return project;
  return layers === 'element' ? elementLayerRules() : [];
}

const EXTERNAL_NAME = /(^|[^a-zäöüß])(ext|extern|external|exterior|aussen|au(ss|ß)en\w*)([^a-zäöüß]|$)/i;
const INTERNAL_NAME = /(^|[^a-zäöüß])(int|intern|internal|interior|innen\w*)([^a-zäöüß]|$)/i;

/**
 * Whether an element is external: its `IsExternal` property (`Pset_*Common`) when a set has one, else what its name says (`Wand-Ext-ERDG-1`,
 * `Wall Internal`: a model that does not fill the property often still names its walls so); undefined when neither says.
 */
export function isExternalOf(properties: Record<string, Record<string, unknown>> | undefined, name?: string): boolean | undefined {
  for (const set of Object.values(properties ?? {})) {
    const v = set?.IsExternal;
    if (v === true || v === 'true' || v === 'TRUE' || v === 'T') return true;
    if (v === false || v === 'false' || v === 'FALSE' || v === 'F') return false;
  }
  if (!name) return undefined;
  if (EXTERNAL_NAME.test(name)) return true;
  return INTERNAL_NAME.test(name) ? false : undefined;
}

/**
 * Where a viewport's drawing is on the sheet: `x`,`y` are the paper position of the drawing's origin, `s` paper millimetres per drawing
 * metre. The way back from the paper to the model: `modelPoint`.
 */
export interface ModelFrame { x: number; y: number; s: number }

/** On a sheet pen, with the DXF options (`DxfSheetOptions`): the class and `IsExternal` of what the pen draws, and where its viewport's drawing is on the paper. */
export interface DxfPenTags { ifcType?: string; external?: boolean; curtainPanel?: boolean; /** A generic element's sublayer (`elementSublayersOf`). */ sublayer?: string; frame?: ModelFrame; /** The view of the viewport the pen draws in, with `frame`: what a working file per view is cut by. */ viewId?: string }

/** Where a viewport's annotation stands in the model, for a working file per view (`sheetGraphicToDxf`): its frame and view, as its pens carry them. */
export type ModelTags = Pick<DxfPenTags, 'frame' | 'viewId'>;

/** A viewport's annotation (`SheetText`, `SheetStroke`) tagged with where it stands in the model; untagged when no frame is kept (`modelFrames`). */
export const inModel = <T extends object>(tags: ModelTags | null, list: readonly T[]): T[] => (tags ? list.map((x) => ({ ...x, ...tags })) : [...list]);

/**
 * A paper point (millimetres, y down as drawn) in the model, metres, y up, as a CAD file reads it: the viewport as it reads on the sheet,
 * at true size, about the drawing's origin. Only scaled and moved, never mirrored (#831): a plan's x and y are the IFC's east and north
 * (the drawing's second axis is the viewer's Z, south, which the paper already draws downwards), an elevation's are along the view and
 * the real height, and a text, an arc or a hatch keeps its sense. Taking the paper back through the cut's signs (`paperSigns`) gave the
 * drawing's own axes instead, and wrote a plan as (x, -y).
 */
export function modelPoint(frame: ModelFrame, p: Point2D): Point2D {
  return { x: (p.x - frame.x) / frame.s, y: (frame.y - p.y) / frame.s };
}

/** `$INSUNITS` of a DXF: 4 millimetres (paper, and a model in millimetres), 6 metres (model). */
export const insunitsOf = (units: DxfUnits): number => (units === 'model' ? 6 : 4);

/**
 * A viewport's frame for a working file in `units`: paper millimetres per drawing unit instead of per metre, so that `modelPoint`, the
 * text heights and the line-type patterns all come out in the file's units together (#1078: a 10 m wall is 10000 in millimetres).
 */
export const frameInUnits = (frame: ModelFrame, units: DxfUnits | undefined): ModelFrame => ({ ...frame, s: frame.s / modelUnitsPerMetre(units) });

/** What a sheet is drawn with for a DXF (`sheetGraphic`'s last argument): pens split by element (`byElement`), viewports' frames kept (`modelFrames`), and the names the external-or-not rule reads. */
export interface DxfSheetOptions {
  byElement?: boolean;
  modelFrames?: boolean;
  nameOf?: (entityId: number) => string | undefined;
  /** Whether an element is a curtain wall panel (`curtainPanelIdsOf`): only those plates go on A-GLAZ-CURT. */
  curtainPanelOf?: (entityId: number) => boolean;
  /** What a generic element is, as one field of a layer name (`elementSublayersOf`); undefined for every other element. */
  sublayerOf?: (entityId: number) => string | undefined;
}

/** A pen's line, as far as the element layer standard reads it. */
interface Subjected { ifcType?: string; entityId?: number }

/** What the element layer standard reads of a pen (`DxfPenTags`), as the subject its tags are made from (`penTags`). */
export type ElementTags = Pick<DxfPenTags, 'ifcType' | 'external' | 'curtainPanel' | 'sublayer'>;

/** A sheet pen's element tags alone: what `sheetGraphicToDxf` names its layer by. */
export const elementTagsOf = (p: ElementTags): ElementTags => ({
  ...(p.ifcType ? { ifcType: p.ifcType } : {}), ...(p.external !== undefined ? { external: p.external } : {}), ...(p.curtainPanel ? { curtainPanel: true } : {}), ...(p.sublayer ? { sublayer: p.sublayer } : {}),
});

/** How the pens of a viewport are split and tagged by element: `split` (for `penGroups`; absent unless by element) and `tags` (the class and `IsExternal` of a pen's first line). */
export function elementPens(dxf: DxfSheetOptions, propertiesOf: ((id: number) => Record<string, Record<string, unknown>> | undefined) | undefined) {
  const externalOf = (id: number | undefined) => (id === undefined ? undefined : isExternalOf(propertiesOf?.(id), dxf.nameOf?.(id)));
  const panel = (id: number | undefined) => id !== undefined && !!dxf.curtainPanelOf?.(id);
  const sublayer = (id: number | undefined) => (id === undefined ? undefined : dxf.sublayerOf?.(id));
  return {
    split: dxf.byElement ? (l: Subjected) => `|${l.ifcType ?? ''}|${externalOf(l.entityId) ?? ''}|${panel(l.entityId) ? 'panel' : ''}|${sublayer(l.entityId) ?? ''}` : undefined,
    tags: (who: Subjected | undefined): ElementTags => {
      if (!dxf.byElement || !who) return {};
      const external = externalOf(who.entityId);
      const sub = sublayer(who.entityId);
      return { ...(who.ifcType ? { ifcType: who.ifcType } : {}), ...(external !== undefined ? { external } : {}), ...(panel(who.entityId) ? { curtainPanel: true } : {}), ...(sub ? { sublayer: sub } : {}) };
    },
  };
}
