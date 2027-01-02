/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A model's starting set laid out as sheets of shapes, ready for
 * `exportPdf` and `sheetGraphicToDxf`.
 */

import type { EmptyDiscipline } from './empty-discipline.js';
import { elementLayerKeyReader } from './dxf-element-name.js';
import { curtainPanelTest } from './curtain-panel.js';
import type { DefaultSet } from './default-set.js';
import type { ProjectSheet, ProjectView } from './document.js';
import type { OpenedModel } from './model.js';
import { activeColourScheme, resolveScheme, planHeights, type SchemeResult } from './colour-fills.js';
import { propertyValueReader } from './colour-scheme-read.js';
import { sheetGraphic, type SheetGraphic } from './sheet-graphic.js';
import { readStoreFacts } from './title-block-records.js';
import { projectTitleFields } from './title-block-sources.js';
import { northOfStore } from './true-north.js';
import { sheetFormat, type UnitsAndNumbers } from './units-and-numbers.js';
import { containerIndexOf, meshesOfView } from './container-index.js';
import { drawnBoundsOf, withPlanSlots, type DrawnBounds } from './plan-slots.js';
import { inElementOrder } from '@ifc-lite/drawing-2d';
import { generateViewDrawings, siteMeshesOf, terrainMeshesOf } from './view-drawings.js';
import { withModelContours } from './contour-drawing.js';
import { storeyFloorsOf } from './plan-projection.js';
import type { OpeningSymbol } from './opening-symbols.js';
import { planSymbolsOn, readPlanSymbols, withPlanSymbols } from './plan-symbols.js';
import type { JoineryProject } from './joinery-schedule.js';
import { PEN_TABLE, viewStyler, type PenTable } from './view-style.js';
import { headlessMaterialOf, headlessPropertiesOf } from './headless-reads.js';
import { joinedReads, modelOpenings } from './set-sheets-joined.js';
import type { JoinedModels } from './joined-models.js';
import type { SurfaceFill } from './surface-fills.js';
import { headlessMaterialSource, meshMaterialName, viewSurfaceFills } from './material-colour.js';
import { materialResolver } from './material-drawing.js';
import type { ProjectMaterial } from './materials.js';
import { resolveViewGraphics } from './view-templates.js';
import type { SheetAnnotations } from './sheet-annotations.js';
import type { SheetSchedules } from './sheet-schedules.js';

export { headlessMaterialOf, headlessPropertiesOf };

export interface SheetGraphicsOptions {
  /** Cut each view's drawing from the meshes (default true); without it the sheets carry their frames and titles only. */
  drawings?: boolean;
  /** A view whose drawing could not be made; the sheet keeps its title. */
  onDrawingError?: (view: ProjectView, error: unknown) => void;
  /** A plan whose drawing holds nothing at all, even as the app draws it; the sheet prints its frame and title only. `why`: what a discipline plan left out, when that is the reason. */
  onEmptyView?: (view: ProjectView, why: EmptyDiscipline | null) => void;
  /** The pens the drawings are drawn with (a graphic standard's, #365); default: `PEN_TABLE`, the pens the sheets have always printed with. */
  pens?: PenTable;
  /** The language the scale bars' figures are written in (default `en`); the project's "Units and numbers" setting (`doc.unitsAndNumbers`) applies on top. */
  locale?: string;
  /** The project's "Units and numbers" setting; default: the set document's. */
  units?: UnitsAndNumbers;
  /** The language of the title blocks: their dates (`formatTitleBlockDate`; absent: as stored, ISO), the standard layout's captions and the scale of a sheet of several scales (absent: English). */
  language?: string;
  /** A saved project's drafts, drawn on the viewports of the views they are on (#479, `projectSheetOptions`). */
  annotations?: SheetAnnotations;
  /** A saved project's list schedules, drawn where they are placed (#479, `projectSheetOptions`). */
  schedules?: SheetSchedules;
  /** The project's joinery catalogue, mapping and flips, which decide the symbol a door or window gets in a plan; default: none, so only what the model itself configures. */
  joinery?: JoineryProject;
  /** The project's building materials table (#633): a material whose Fill is the IFC colour or a colour paints the faces of elevations and sections. */
  materials?: readonly ProjectMaterial[];
  /** What a DXF of these sheets needs (#831): see `sheetGraphic`'s last argument. */
  dxf?: { byElement?: boolean; modelFrames?: boolean; hatchPatterns?: boolean };
  /** The caller's turn between two views and between two sheets (`DrawTurn`); absent, the set is drawn in one go. */
  turn?: DrawTurn;
  /**
   * The models the given one is joined from (`joinModels`, #994): its meshes then carry joined ids, and what the sheets read of an
   * element is read in the model it belongs to (`set-sheets-joined.ts`). Absent: the given model is one model, read as always.
   */
  joined?: Pick<JoinedModels, 'parts' | 'terrain' | 'site'>;
}

/**
 * A turn given to the caller while a set is drawn: before each view's drawing is cut (`views`) and before each sheet is laid out
 * (`sheets`), with how many of them are done. A page awaits a turn of its event loop here so it repaints and reads a Cancel, and
 * says how far the drawing is. What it throws (an aborted signal's reason) stops the drawing and is thrown on by `sheetGraphics`.
 */
export type DrawTurn = (at: { phase: 'views' | 'sheets'; done: number; total: number }) => Promise<void> | void;

/** Every sheet of `set` as shapes on its paper, in set order, the drawings cut from the building's meshes and clipped to the room the layout made for them. */
export async function sheetGraphics(set: DefaultSet, given: Pick<OpenedModel, 'buildingMeshes' | 'extent'> & Partial<Pick<OpenedModel, 'meshes' | 'dataStore' | 'coordinateInfo'>>, options: SheetGraphicsOptions = {}): Promise<SheetGraphic[]> {
  const { document: doc, levels } = set;
  const { turn } = options;
  // The meshes by element (`inElementOrder`), as the generator takes them: the symbols, the coloured surfaces and the colour
  // schemes are read from the same meshes, and come out in their order (the door drawn first, the face painted first of two
  // at one depth). A set is then the same from the meshes in any order; meshes in that order already are left as they are.
  const model: typeof given = { ...given, buildingMeshes: inElementOrder(given.buildingMeshes), ...(given.meshes ? { meshes: inElementOrder(given.meshes) } : {}) };
  // Several models joined are read each in its own store; one model, in the given store as always.
  const joined = options.joined ? joinedReads(options.joined, model.coordinateInfo) : null;
  const terrain = joined ? joined.terrain : terrainMeshesOf(model.meshes, model.dataStore);
  // A view limited to spatial containers (#933) reads symbols, contours, rooms and surfaces from what they keep, as the drawing is.
  const containers = joined ? joined.containers : model.dataStore ? containerIndexOf(model.dataStore) : undefined;
  const hung = new Set(doc.sheets.flatMap((s) => (s.viewports ?? []).map((vp) => vp.viewId)));
  const wholes = new Map<string, DrawnBounds | null>();
  const drawings = options.drawings === false || !model.extent ? new Map()
    : await generateViewDrawings(doc.views.filter((v) => hung.has(v.id)), model.buildingMeshes, levels, model.extent, options.onDrawingError, options.onEmptyView,
      // A plan of several models is not scoped to one model's storey floors (as the app, which scopes a single model only).
      joined ? null : storeyFloorsOf(model.buildingMeshes, model.dataStore?.spatialHierarchy), terrain, joined ? null : model.dataStore, turn && ((done, total) => turn({ phase: 'views', done, total })),
      // The site a plan is cut from beside the building (#1186): of several models, every model's, the same ground twice once (`joinModels`).
      options.joined ? options.joined.site : siteMeshesOf(model.meshes),
      joined ? { containers: joined.containers, isRoof: joined.isRoof, factsOf: joined.factsOf, silentWallsBear: joined.silentWallsBear } : undefined, (view, whole) => wholes.set(view.id, drawnBoundsOf(whole)));
  // A site plan draws its terrain as contours (#182), as the app's do: the terrain is among all the meshes, not the building's. They
  // are cut and labelled at heights of the model: the meshes' frame's shift, the RTC offset's Z of a model far from the origin included.
  for (const view of terrain.length > 0 ? doc.views : []) {
    const drawing = drawings.get(view.id);
    if (drawing) drawings.set(view.id, withModelContours(drawing, view, [...meshesOfView(terrain, view.graphics, containers)], model.coordinateInfo));
  }
  // A plan draws the 2D symbol of an element that has one in place of its body (#489), as the app's plans do; a view can switch it off.
  const symbols = drawings.size === 0 ? null : joined ? joined.symbols() : model.dataStore ? readPlanSymbols(model.dataStore, model.coordinateInfo).symbols : null;
  for (const view of symbols?.size ? doc.views : []) {
    const drawing = drawings.get(view.id);
    if (drawing && view.kind === 'plan' && planSymbolsOn(resolveViewGraphics(view, doc.viewTemplates))) drawings.set(view.id, withPlanSymbols(drawing, symbols!));
  }
  // A plan draws its doors and windows from their symbols (swing, operation, configured type, custom block), as the app's plans do (`plan-openings.ts`); an elevation or section draws its opening lines over them.
  const openings = new Map<string, readonly OpeningSymbol[]>();
  const dataStore = model.dataStore;
  for (const view of dataStore ? doc.views : []) {
    const drawing = drawings.get(view.id);
    if (!drawing || (view.kind !== 'plan' && view.kind !== 'elevation' && view.kind !== 'section')) continue;
    const graphics = resolveViewGraphics(view, doc.viewTemplates);
    openings.set(view.id, joined
      ? joined.openings(view, drawing, graphics, options.joinery, model.buildingMeshes)
      : modelOpenings({ dataStore: dataStore!, buildingMeshes: model.buildingMeshes, containers, frame: model.coordinateInfo }, options.joinery, view, drawing, graphics));
  }
  // The views coloured by a property (#92): what each paints, from the same rules the app uses (`colour-fills.ts`).
  const schemes = new Map<string, SchemeResult>();
  for (const view of doc.views) {
    const scheme = activeColourScheme(view, doc.viewTemplates);
    const drawing = drawings.get(view.id);
    const valueOf = !scheme ? null : joined ? joined.valueReader(scheme.property) : model.dataStore ? propertyValueReader({ dataStore: model.dataStore, view: null }, scheme.property) : null;
    if (!scheme || !drawing || !valueOf) continue;
    // The rooms are the spaces among the model's meshes: the building's own leave them out (a space is aggregated into its storey, not contained).
    schemes.set(view.id, resolveScheme(scheme, { meshes: meshesOfView(model.meshes ?? model.buildingMeshes, view.graphics, containers), cutPolygons: drawing.cutPolygons, plan: planHeights(view, levels), valueOf }));
  }
  // The drawings carry express ids; a view names its elements by GlobalId (#32, #33).
  const entities = model.dataStore?.entities;
  const globalIdOf = joined ? joined.globalIdOf : entities ? (id: number) => entities.getGlobalId(id) || undefined : undefined;
  const propertiesOf = joined ? joined.propertiesOf : model.dataStore ? headlessPropertiesOf(model.dataStore) : undefined;
  const materialOf = joined ? joined.materialOf : model.dataStore ? headlessMaterialOf(model.dataStore) : undefined;
  // The elevations and sections in the coloured style (#499): the surfaces the building's meshes show, minus what the view hides.
  const surfaces = new Map<string, SurfaceFill[]>();
  for (const view of doc.views) {
    const drawing = drawings.get(view.id);
    const graphics = resolveViewGraphics(view, doc.viewTemplates);
    if (!drawing || (view.kind !== 'elevation' && view.kind !== 'section')) continue;
    const styler = viewStyler({ graphics, pens: options.pens ?? PEN_TABLE, globalIdOf, propertiesOf, materialOf });
    const fills = viewSurfaceFills(meshesOfView(model.buildingMeshes, view.graphics, containers), drawing.config, {
      switch: !!graphics?.colouredSurfaces, table: options.materials ?? [], materialNameOf: (mesh) => (joined ? joined.materialNameOf(mesh) : model.dataStore ? meshMaterialName(model.dataStore, mesh.expressId, mesh.materialId) : null),
      shown: (entityId, ifcType) => styler.face({ entityId, ifcType }).visible,
    });
    if (fills.length > 0) surfaces.set(view.id, fills);
  }
  // The title block's fields as the app fills them from the model (`title-block-sources.ts`): the phase, the roles, the organisation, the address.
  const projectFields = model.dataStore ? projectTitleFields(doc.titleBlock, doc.titleBlockSources, readStoreFacts(model.dataStore)) : undefined;
  // The storeys name the level marks (#979): the set's own, unless the caller says otherwise.
  const annotations = options.annotations && !options.annotations.levels ? { ...options.annotations, levels: set.levels } : options.annotations;
  const project = annotations || options.schedules ? { annotations, schedules: options.schedules } : undefined;
  // A sheet of plans keeps room for what its plans draw, not the whole building (`plan-slots.ts`): measured now they are drawn.
  const extent = model.extent;
  const sized = extent ? { ...doc, sheets: doc.sheets.map((s) => withPlanSlots(s, doc.views, extent, (id) => wholes.get(id) ?? drawnBoundsOf(drawings.get(id)))) } : doc;
  // A view's drawing, colours, surfaces and door and window symbols are let go once the last sheet that draws it is made:
  // a large set no longer holds every view's drawing until its last sheet is done.
  const last = lastSheetOfViews(sized.sheets);
  const byView: readonly { delete(viewId: string): boolean }[] = [drawings, schemes, surfaces, openings];
  // What a DXF by element reads of an element: in its own model when several are joined, whose ids no one store knows.
  const dxfReads = !options.dxf ? {} : joined ? joined.dxf : {
    ...(entities ? { nameOf: (id: number) => entities.getName(id) || undefined } : {}),
    ...(model.dataStore ? { curtainPanelOf: curtainPanelTest(model.dataStore), layerKeyOf: elementLayerKeyReader(model.dataStore) } : {}),
  };
  const graphics: SheetGraphic[] = [];
  for (const [i, sheet] of sized.sheets.entries()) {
    if (turn) await turn({ phase: 'sheets', done: i, total: sized.sheets.length });
    const graphic = sheetGraphic(sheet, sized, drawings, model.extent, schemes, globalIdOf, propertiesOf, options.pens ?? PEN_TABLE, materialOf, projectFields, options.language, { north: model.dataStore ? northOfStore(model.dataStore) : null, locale: sheetFormat(options.locale ?? 'en', options.units ?? doc.unitsAndNumbers) }, project, surfaces, openings, joined ? materialResolver(joined.materialSource, options.materials ?? []) : model.dataStore ? materialResolver(headlessMaterialSource(model.dataStore), options.materials ?? []) : undefined, options.dxf && { ...options.dxf, ...dxfReads });
    for (const vp of sheet.viewports ?? []) if (last.get(vp.viewId) === i) for (const held of byView) held.delete(vp.viewId);
    graphics.push(graphic);
  }
  return graphics;
}

/** For each view the sheets draw, the index in `sheets` of the last sheet with a viewport on it: after that sheet nothing reads its drawing. */
export function lastSheetOfViews(sheets: readonly ProjectSheet[]): Map<string, number> {
  const last = new Map<string, number>();
  sheets.forEach((sheet, i) => { for (const vp of sheet.viewports ?? []) last.set(vp.viewId, i); });
  return last;
}
