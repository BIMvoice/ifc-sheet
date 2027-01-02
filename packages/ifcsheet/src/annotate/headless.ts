/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * "Annotate the set" on a model opened headlessly (#707, steps 6 and 7): the drawings `generateViewDrawings` cuts go to
 * `annotateViews`, with the commands' inputs read from the model's meshes, spaces and labels (the list provider the lists
 * and schedules read). What `ifcsheet build --annotate` and the MCP tool `ifcsheet_annotate` call, so the two draft the same
 * dimensions, tags and level marks the app's "Annotate the set" does. The drafts come back to be printed as the project's
 * (`withDrafts`, `annotationsOf`).
 */

import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { QuantityType, type QuantitySet } from '@ifc-lite/data';
import { extractAllEntityAttributes } from '@ifc-lite/parser';
import { sheetsWithAnnotationRoom, type PaperStep, type SheetContinued, type TightSheet } from '../annotation-layout.js';
import type { AnnotationType } from '../annotation-type.js';
import type { DefaultSet } from '../default-set.js';
import { annotationRects } from '../dimall/annotation-rects.js';
import { openingObstacles, type ObstacleBox } from '../dimall/plan-obstacles.js';
import { gridAxesOfModel, gridObstacles, gridShapesOf } from '../grid-overlay.js';
import { AXIS_NAME, annotationFrameOf } from '../drawing-frame.js';
import { levelMarkAt } from '../level-datum.js';
import { elementWords } from '../levelall/parapet.js';
import { DEFAULT_VIEW_SCALE } from '../viewport-annotation.js';
import { planOpeningSymbols } from '../plan-openings.js';
import { resolveViewGraphics } from '../view-templates.js';
import { tableMeasure, type DimAllMeasure } from '../dimall/measure.js';
import { detailInputsOf, sectionInputsOf } from '../dimall/detail-inputs.js';
import { planParts } from '../dimall/parts.js';
import { DEFAULT_DIM_STYLE } from '../draft-styles.js';
import { DEFAULT_TEXT_STYLE } from '../draft-look.js';
import type { DraftEntity, DraftLayer } from '../draft-types.js';
import { DEFAULT_DRAFT_LAYER } from '../default-draft-layer.js';
import type { PlanProjectView, ProjectDocument, ProjectSheet, ProjectView } from '../document.js';
import { freshProjectId } from '../ids.js';
import type { LabelElement, QuantitySetLike } from '../labels/label-resolve.js';
import { settleDetailMarks } from '../cross-ref/detail-marks.js';
import { sectionCutLines } from '../cross-ref/section-lines.js';
import { dashedLinesOf, isDashedLine, seenLinesOf, viewElements as viewElementsOf } from '../labels/view-elements.js';
import { createHeadlessListProvider } from '../list-provider.js';
import type { OpenedModel } from '../model.js';
import { storeyFloorsOf } from '../plan-projection.js';
import type { SheetAnnotations } from '../sheet-annotations.js';
import { paperUnitFor, styledParamsIn, styleBookOf } from '../style-fit.js';
import { drawingWith } from '../discipline-plan.js';
import { taggedArea } from '../drawing-crop.js';
import { disciplineReader } from '../discipline-store-facts.js';
import { containerIndexOf, meshesOfView } from '../container-index.js';
import { roomsOfCut } from '../tagall/cut-rooms.js';
import { roomsOfPlan } from '../tagall/rooms.js';
import { TAGALL_TYPES, type TagParts } from '../tagall/types.js';
import { elementMark, markIndex, markKey } from '../element-mark.js';
import { DEFAULT_JOINERY_MAPPING } from '../joinery-mapping.js';
import type { JoinerySpec } from '@ifc-lite/create';
import type { JoineryMapping } from '../joinery-mapping.js';
import type { JoineryCellOverride } from '../joinery-overrides.js';
import { joineryScheduleData } from '../joinery-schedule.js';
import { scheduleModelsOf } from '../schedule-models.js';
import type { SheetLocale } from '../units-and-numbers.js';
import { generateViewDrawings, siteMeshesOf, terrainMeshesOf } from '../view-drawings.js';
import type { AnnotateChoices } from './choices.js';
import { roomNumberOf } from '../labels/room-number.js';
import { annotateViews, type AnnotateReaders, type AnnotateView, type AnnotateViewsResult, type LabelPresetChoice, type ReadCall } from './views.js';

export { DEFAULT_DRAFT_LAYER };

type AnnotateModel = Pick<OpenedModel, 'buildingMeshes' | 'meshes' | 'extent' | 'dataStore' | 'coordinateInfo'>;
type AnnotatedView = Extract<ProjectView, { kind: 'plan' | 'elevation' | 'section' }>;
type HeadlessView = AnnotateView & { scale?: number | undefined };

export interface HeadlessAnnotateInput {
  model: AnnotateModel;
  set: Pick<DefaultSet, 'document' | 'levels' | 'paperChosen'>;
  choices: AnnotateChoices;
  /** Which labels TAGALL places; absent: every kind. */
  tagParts?: TagParts;
  /** The model's file name, which a label preset's model condition reads (#1076); absent: a model condition matches nothing. */
  modelName?: string;
  /** A label preset TAGALL runs on each plan after its own tags (#1076), with the project's label types its groups name. */
  labelPreset?: LabelPresetChoice;
  /** The label types TAGALL draws with, a project's own (`projectTagAllTypes`, #842: its gap); absent: the standard ones. */
  tagAllTypes?: { mark: AnnotationType; room: AnnotationType };
  /** The set's drafts before the run; a command adds only what is missing from them. */
  existing?: readonly DraftEntity[];
  /** What the project's sheets print the drafts with (its styles and layers), for the room they take; absent: the standard styles. */
  annotations?: SheetAnnotations;
  /** Only these views (by id); absent: every plan, elevation and section the choices give a command. */
  viewIds?: ReadonlySet<string>;
  /** The joinery catalogue, symbol mapping and typed marks the schedule numbers the openings by; default: the model's own types and the default mapping. */
  joinery?: { joineryTypes?: readonly JoinerySpec[]; joineryMapping?: JoineryMapping; joineryOverrides?: readonly JoineryCellOverride[] };
  /** The language of the labels and figures; default English. */
  locale?: SheetLocale;
  /** Where ids come from; default fresh project ids. */
  newId?: () => string;
  /** The sheets are what a rule says (a book, a permit, a set template): none is added for room. */
  keepSheets?: boolean;
}

export interface HeadlessAnnotateResult extends AnnotateViewsResult {
  /** The set's drafts after the run: the ones it had (moved ones in their new place) and the ones the run added. */
  all: DraftEntity[];
  /** The set's sheets with room for the drafts: the drawings of a sheet the layout placed stand apart by what their annotation measures (`sheetsWithAnnotationRoom`). */
  sheets: ProjectSheet[];
  /** The sheets whose annotation is larger than their drawing area: it is printed whole, over what is beside it. */
  tight: TightSheet[];
  /** The sheets whose drawings went on over next sheets of their series, in `sheets` too. */
  continued: SheetContinued[];
  /** The sheets put on a larger paper to hold their annotation; only in a set whose papers the layout chose (`DefaultSet.paperChosen`). */
  papers: PaperStep[];
}

const withLengths = (set: QuantitySet): QuantitySetLike => ({
  name: set.name,
  quantities: set.quantities.map((q) => ({ name: q.name, value: q.value, length: q.type === QuantityType.Length })),
});

/** An element of the model as a label reads it, by GlobalId, from the same list provider the schedules use. */
function elementReader(dataStore: NonNullable<AnnotateModel['dataStore']>, renderIdOf: (guid: string) => number | undefined, markOf: (id: number, tag: string) => string, modelName?: string): (guid: string) => LabelElement | null {
  const p = createHeadlessListProvider(dataStore);
  const longNames = new Map<number, string>();
  const longNameOf = (id: number): string => {
    let name = longNames.get(id);
    if (name === undefined) {
      const value = dataStore.source?.length && dataStore.entityIndex ? extractAllEntityAttributes(dataStore, id).find((a) => a.name === 'LongName')?.value : undefined;
      longNames.set(id, (name = typeof value === 'string' ? value : ''));
    }
    return name;
  };
  return (guid) => {
    const id = renderIdOf(guid);
    if (id === undefined) return null;
    return {
      attribute: (name) => {
        switch (name) {
          case 'Name': return p.getEntityName(id);
          case 'Tag': return p.getEntityTag(id);
          case 'LongName': return longNameOf(id);
          case 'RoomNumber': return roomNumberOf(p.getEntityName(id), longNameOf(id));
          case 'Mark': return markOf(id, p.getEntityTag(id));
          case 'TagName': return '';
          case 'ObjectType': return p.getEntityObjectType(id);
          case 'Description': return p.getEntityDescription(id);
          case 'PredefinedType': return p.getEntityPredefinedType?.(id) ?? '';
          case 'GlobalId': return p.getEntityGlobalId(id);
        }
      },
      className: () => p.getEntityTypeName(id),
      typeName: () => p.getEntityDefiningTypeName?.(id) ?? '',
      propertySets: () => p.getPropertySets(id),
      quantitySets: () => p.getQuantitySets(id).map(withLengths),
      typePropertySets: () => p.getTypePropertySets?.(id) ?? [],
      typeQuantitySets: () => (p.getTypeQuantitySets?.(id) ?? []).map(withLengths),
      materials: () => p.getMaterialNames?.(id) ?? [],
      storey: () => p.getStoreyName?.(id) ?? '',
      lengthUnitScale: () => dataStore.lengthUnitScale ?? 1,
      // A label preset's model condition reads the model's file name (#1076).
      ...(modelName ? { modelName: () => modelName } : {}),
    };
  };
}

/**
 * What the commands read from a view of `model`: its drawing's parts and elements, the plan's rooms, the labels of the elements.
 * `wholes`: each discipline plan before its elements were left out and each detail before its crop (`generateViewDrawings`), where DIMALL reads the walls.
 */
export function readersOf(model: AnnotateModel, set: Pick<DefaultSet, 'document' | 'levels'>, existing: readonly DraftEntity[], joinery: HeadlessAnnotateInput['joinery'], tagAllTypes?: HeadlessAnnotateInput['tagAllTypes'], modelName?: string, wholes?: ReadonlyMap<string, Drawing2D>): AnnotateReaders<HeadlessView, Drawing2D> {
  const book = styleBookOf(undefined, undefined);
  const current = { textStyle: DEFAULT_TEXT_STYLE.id, dimStyle: DEFAULT_DIM_STYLE.id };
  const ds = model.dataStore;
  // A view limited to spatial containers (#933) is annotated from what they keep, as the app's `viewInputs` reads it (`geometryOfView`).
  const containers = ds ? containerIndexOf(ds) : undefined;
  const viewOf = (c: ReadCall<HeadlessView, Drawing2D>) => set.document.views.find((v) => v.id === c.view.id)?.graphics;
  const guidOf = (renderId: number) => ds?.entities.getGlobalId(renderId) || null;
  const byGuid = new Map<string, number>();
  // A door or window carries the mark the joinery schedule gives it (typed mark, its Tag, else its type's D1/W1), as the app's plan tag does.
  let marks: Map<string, string> | undefined;
  const markOf = (id: number, tag: string): string => {
    if (!ds) return elementMark({ tag, typeMark: '' });
    if (!marks) {
      const project = { joineryTypes: joinery?.joineryTypes ?? [], joineryMapping: joinery?.joineryMapping ?? DEFAULT_JOINERY_MAPPING };
      marks = markIndex(joineryScheduleData(scheduleModelsOf({ dataStore: ds, meshes: model.meshes }), project, 'all').entries, joinery?.joineryOverrides);
    }
    return marks.get(markKey('model', id)) ?? elementMark({ tag, typeMark: '' });
  };
  const read = ds ? elementReader(ds, (guid) => byGuid.get(guid), markOf, modelName) : () => null;
  // The frame a view is annotated in, by the cut axis of its drawing as the app's `annotationFrameOf` says: a cut on y runs drawing-y down the screen (up = -1), a side cut mirrors x (right = -1). One measure serves the label's anchor, its box and the boxes of what is placed.
  const measureOf = (drawing: Drawing2D): DimAllMeasure => ({ ...tableMeasure, frame: { ...tableMeasure.frame, ...annotationFrameOf(AXIS_NAME[drawing.config.plane.axis]) } });
  const rectsOfView = (drawing: Drawing2D) => annotationRects(measureOf(drawing), set.levels);
  const plans = new Map(set.document.views.filter((v): v is PlanProjectView => v.kind === 'plan').map((v) => [v.id, v]));
  const paperUnit = (c: ReadCall<HeadlessView, Drawing2D>) => paperUnitFor(c.view.id, set.document.sheets, [{ id: c.view.id, scale: c.view.scale }]);
  // Annotation sizes are paper sizes at the view's scale, as the open view reads them.
  const placement = (c: ReadCall<HeadlessView, Drawing2D>) => ({ viewId: c.view.id, layerId: DEFAULT_DRAFT_LAYER.id, textHeight: 0.25 * ((c.view.scale ?? 100) / 100), textStyle: current.textStyle, dimStyle: current.dimStyle, paperUnit: paperUnit(c) });
  // What the plan draws over its cut that a label keeps clear of: its door leaves and swings and window frames, as the app's `planSymbolObstacles` reads them (#707).
  const obstacleMemo = new Map<string, ObstacleBox[]>();
  const obstaclesOf = (c: ReadCall<HeadlessView, Drawing2D>): ObstacleBox[] => {
    const known = obstacleMemo.get(c.view.id);
    if (known) return known;
    const plan = plans.get(c.view.id);
    if (!plan || !ds) return [];
    const sources = { live: { dataStore: ds, view: null }, project: { joineryTypes: joinery?.joineryTypes ?? [], joineryMapping: joinery?.joineryMapping ?? DEFAULT_JOINERY_MAPPING }, frame: model.coordinateInfo };
    const graphics = resolveViewGraphics(plan, set.document.viewTemplates);
    const boxes = openingObstacles(planOpeningSymbols(meshesOfView(model.buildingMeshes, viewOf(c), containers), c.drawing.config.plane, sources, graphics, plan.level));
    // The grid, as the app's `gridOverlays` draws it: on unless the view hides it, its bubbles at the ends the view sets, at the view's scale.
    if (graphics?.grid?.visible ?? true) {
      const scale = plan.scale && plan.scale > 0 ? plan.scale : DEFAULT_VIEW_SCALE;
      const axes = gridAxesOfModel(ds, model.coordinateInfo, plan.level.storeyGlobalIds);
      boxes.push(...gridObstacles(gridShapesOf(axes, 'plan', c.drawing.config.plane, graphics?.grid?.ends ?? 'both', scale / 1000, c.drawing.bounds)));
    }
    obstacleMemo.set(c.view.id, boxes);
    return boxes;
  };
  const disciplines = ds ? disciplineReader(ds, set.levels, guidOf) : undefined;
  const roomsOf = (c: ReadCall<HeadlessView, Drawing2D>) => {
    const plan = plans.get(c.view.id);
    if (!plan || !ds) return [];
    const draws = disciplines?.draws(plan);
    const rooms = roomsOfPlan(plan, set.levels, { meshes: [...meshesOfView(model.meshes, viewOf(c), containers)] }, guidOf, c.drawing.config.plane);
    return draws ? rooms.filter((r) => draws(r.renderId, 'IfcSpace')) : rooms;
  };
  // A discipline plan is read as it is painted (`disciplineDrawn`), and its walls with the doors and windows in them (`disciplineMeasured`), as the app's `viewInputs` reads them.
  const measuredOf = (c: ReadCall<HeadlessView, Drawing2D>): Drawing2D => {
    const whole = wholes?.get(c.view.id), plan = plans.get(c.view.id);
    if (!whole) return c.drawing;
    const measures = plan ? disciplines?.measures(plan) : undefined;
    return measures ? drawingWith(whole, measures) : detailViewOf(c) ? whole : c.drawing;
  };
  // A section or an elevation tags the rooms its plane cuts, as the app's `viewInputs` reads them (#677).
  const tagRoomsOf = (c: ReadCall<HeadlessView, Drawing2D>) => (c.view.kind === 'plan' ? roomsOf(c) : roomsOfCut(c.drawing.config.plane, c.drawing, [...meshesOfView(model.meshes, viewOf(c), containers)], guidOf));
  // The dashed lines of a plan and the cut lines its sheet will draw over it, which its tags and room figures keep off.
  const cutLinesOf = (c: ReadCall<HeadlessView, Drawing2D>) => {
    const plan = plans.get(c.view.id);
    return plan ? sectionCutLines(plan, set.document.views, c.placed, c.drawing.config.plane, c.drawing.bounds) : [];
  };
  const acrossLinesOf = (c: ReadCall<HeadlessView, Drawing2D>) => [...dashedLinesOf(c.drawing), ...cutLinesOf(c)];
  const detailViewOf = (c: ReadCall<HeadlessView, Drawing2D>) => set.document.views.find((v) => v.id === c.view.id)?.detail;
  const areaOf = (c: ReadCall<HeadlessView, Drawing2D>) => taggedArea(set.document.views.find((v) => v.id === c.view.id));
  // The height a point of a section or an elevation stands for, as a level mark reads it.
  const heightIn = (c: ReadCall<HeadlessView, Drawing2D>) => (p: { x: number; y: number }) => levelMarkAt(c.drawing.config.plane, p, model.coordinateInfo, set.levels);
  return {
    draftsOf: (view) => existing.filter((d) => d.viewId === view.id),
    dimall: (c) => ({
      ...placement(c), placed: c.placed, parts: planParts(measuredOf(c), meshesOfView(model.buildingMeshes, viewOf(c), containers), { detail: !!detailViewOf(c) || c.view.kind === 'section' }), rooms: roomsOf(c), obstacles: obstaclesOf(c), newId: c.newId, book, locale: c.locale,
      firstMm: undefined, settings: { textHeight: placement(c).textHeight, textStyle: current.textStyle, dimStyle: current.dimStyle },
      reader: { sectionLink: () => null, measure: measureOf(c.drawing) }, rectsOf: rectsOfView(c.drawing),
      // A detail is dimensioned through what its cut passes through (`planDetailDimAll`): the crop, and on a section or elevation the floors.
      ...(detailViewOf(c) ? { lines: c.drawing.lines.map((l) => ({ a: { x: l.line.start.x, y: l.line.start.y }, b: { x: l.line.end.x, y: l.line.end.y } })), detail: detailInputsOf(detailViewOf(c)!, c.view.kind, heightIn(c), set.levels, measureOf(c.drawing).frame) } : {
        lines: c.drawing.lines.filter((l) => !isDashedLine(l)).map((l) => ({ a: { x: l.line.start.x, y: l.line.start.y }, b: { x: l.line.end.x, y: l.line.end.y } })), acrossLines: acrossLinesOf(c), cutLines: cutLinesOf(c),
        // A whole section is dimensioned in heights beside the building (`planSectionDimAll`).
        ...(c.view.kind === 'section' ? { section: sectionInputsOf(c.drawing.lines.map((l) => ({ a: l.line.start, b: l.line.end })), heightIn(c), set.levels, measureOf(c.drawing).frame) } : {}),
      }),
    }),
    tagall: (c) => {
      const onPlan = c.view.kind === 'plan';
      // A section or an elevation gives TAGALL every element of its drawing too: the doors and windows it shows are tagged (#1028).
      const drawn = viewElementsOf(c.drawing);
      const elements = onPlan ? drawn : [];
      const targets = drawn.flatMap((e) => {
        const guid = guidOf(e.renderId);
        if (!guid) return [];
        byGuid.set(guid, e.renderId);
        return [{ guid, className: ds?.entities.getTypeName(e.renderId) ?? '', anchor: e.anchor, renderId: e.renderId, ring: e.ring }];
      });
      const rooms = tagRoomsOf(c);
      for (const r of rooms) byGuid.set(r.guid, r.renderId);
      const [mark, room] = tagAllTypes ? [tagAllTypes.mark, tagAllTypes.room] : TAGALL_TYPES;
      return {
        onPlan, elements, ...(onPlan ? { acrossLines: acrossLinesOf(c) } : { cutElements: drawn.filter((e) => e.cut), seenLines: seenLinesOf(c.drawing) }), targets, rooms, existing: c.placed, ...(onPlan ? {} : { setDrafts: [...existing, ...(c.addedBefore ?? [])] }), obstacles: onPlan ? obstaclesOf(c) : [], placement: { ...placement(c), locale: c.locale }, types: { mark, room },
        // A detail and an interior elevation tag only what they show, as the app's do.
        ...(areaOf(c) ? { crop: areaOf(c) } : {}),
        env: { read, ...measureOf(c.drawing).frame, styled: (viewId, shape, cur) => styledParamsIn(book, paperUnit(c), shape, cur), newId: c.newId },
        reader: { sectionLink: () => null, measure: measureOf(c.drawing) }, rectsOf: rectsOfView(c.drawing),
      };
    },
    levelall: (c) => ({
      kind: c.view.kind, crop: detailViewOf(c), elements: viewElementsOf(c.drawing), levels: set.levels, existing: c.placed, rectsOf: rectsOfView(c.drawing), placement: placement(c), widthOf: measureOf(c.drawing).widthOf, screenRight: measureOf(c.drawing).frame.right > 0 ? 1 : -1, locale: c.locale,
      // A section's drawing y is measured from its plane's origin: its levels are read through the plane, as the app's `levelAt` reads them (#675),
      // and as heights above the project's ±0.00: the model's height (a model far from the origin is meshed less its RTC offset, Z
      // included) less the ground storey's floor below its Elevation (`levelMarkAt`), as a plan's mark reads its storey.
      heightAt: heightIn(c),
      describe: (renderId) => {
        const guid = guidOf(renderId);
        if (guid) byGuid.set(guid, renderId);
        return guid ? elementWords(read(guid)) : null;
      },
      styled: (viewId, shape, cur) => styledParamsIn(book, paperUnit(c), shape, cur), newId: c.newId,
    }),
  };
}

/**
 * The drawing of the view `id` the commands read. A detail of a plan is read whole: TAGALL and DIMALL take its crop themselves, and a window the
 * crop cuts keeps its tag at its own middle, off its reveal. A detail of a section or an elevation is read as it is shown.
 */
export function drawingToAnnotate(id: string, views: readonly AnnotatedView[], drawings: ReadonlyMap<string, Drawing2D>, wholes: ReadonlyMap<string, Drawing2D>): Drawing2D | undefined {
  const view = views.find((v) => v.id === id);
  return (view?.kind === 'plan' && view.detail && !view.discipline ? wholes.get(id) : undefined) ?? drawings.get(id);
}

/** The plans, elevations and sections of `document` that `choices` give a command, as the commands see a view. */
export function annotatableViews(document: ProjectDocument, only?: ReadonlySet<string>): { views: HeadlessView[]; all: AnnotatedView[] } {
  const all = document.views.filter((v): v is AnnotatedView => (v.kind === 'plan' || v.kind === 'elevation' || v.kind === 'section') && (!only || only.has(v.id)));
  return { all, views: all.map((v) => ({ id: v.id, name: v.name, kind: v.kind, scale: v.scale, ...(v.detail ? { detail: v.detail } : {}) })) };
}

/** Annotate `set` of `model`: TAGALL and DIMALL on the plans, TAGALL and LEVELALL on the elevations and sections, as `choices` say. */
export async function annotateSetHeadless(input: HeadlessAnnotateInput): Promise<HeadlessAnnotateResult> {
  const { model, set, choices } = input;
  const existing = input.existing ?? [];
  const { all, views } = annotatableViews(set.document, input.viewIds);
  // A sheet is laid out by all its drawings, so the ones beside an annotated view are drawn too.
  const ids = new Set(all.map((v) => v.id));
  const beside = new Set(set.document.sheets.filter((s) => s.viewports?.some((vp) => ids.has(vp.viewId))).flatMap((s) => (s.viewports ?? []).map((vp) => vp.viewId)));
  const drawn = set.document.views.filter((v) => ids.has(v.id) || beside.has(v.id));
  const wholes = new Map<string, Drawing2D>();
  const drawings = model.extent && views.length > 0
    ? await generateViewDrawings(drawn, model.buildingMeshes, set.levels, model.extent, undefined, undefined, storeyFloorsOf(model.buildingMeshes, model.dataStore?.spatialHierarchy), terrainMeshesOf(model.meshes, model.dataStore), model.dataStore, undefined, siteMeshesOf(model.meshes), undefined, (view, whole) => wholes.set(view.id, whole))
    : new Map<string, Drawing2D>();
  const result = await annotateViews<HeadlessView, Drawing2D>({
    views, choices, ...(input.tagParts || input.labelPreset ? { presets: { ...(input.tagParts ? { tagParts: input.tagParts } : {}), ...(input.labelPreset ? { labelPreset: input.labelPreset } : {}) } } : {}), readers: readersOf(model, set, existing, input.joinery, input.tagAllTypes, input.modelName, wholes),
    drawingOf: async (view) => {
      const drawing = drawingToAnnotate(view.id, all, drawings, wholes);
      return drawing ? { drawing } : { drawing: null, error: 'the view has nothing to draw' };
    },
    newId: input.newId ?? (() => freshProjectId('draft')), locale: input.locale ?? 'en',
  });
  const moved = [...result.drafts.values()].reduce((m, d) => new Map([...m, ...d.update]), new Map<string, DraftEntity['shape']>());
  const added = [...result.drafts.values()].flatMap((d) => d.add);
  const drafts = [...existing.map((d) => { const shape = moved.get(d.id); return shape ? { ...d, shape } : d; }), ...added];
  const room = model.extent
    ? sheetsWithAnnotationRoom({ document: set.document, extent: model.extent, drawings, annotations: { ...(input.annotations ?? annotationsOf(drafts, input.locale ?? 'en')), drafts, levels: set.levels }, before: existing, ...(input.keepSheets ? { keepSheets: true } : {}), ...(set.document.sheetNumbering ? { scheme: set.document.sheetNumbering } : {}), ...(set.paperChosen ? { paperChosen: true } : {}) })
    : { sheets: set.document.sheets, tight: [], papers: [], continued: [] };
  // A detail that went on a next sheet is named there by its mark, whose label is stored.
  return { ...result, all: settleDetailMarks(drafts, set.document.views, room.sheets), ...room };
}

/** `document` with `drafts` as the set's drafts (and layer "0" when it has no layers), where the sheets' drawing reads them (`readProjectSet`). */
export function withDrafts(document: ProjectDocument, drafts: readonly DraftEntity[]): ProjectDocument {
  const layers = (document as { draftLayers?: DraftLayer[] }).draftLayers;
  const next = { ...document, drafts: [...drafts], draftLayers: layers?.length ? layers : [DEFAULT_DRAFT_LAYER] };
  return next;
}

/** What the sheets print the drafts with, for a set that has no project's styles: the standard text and dimension styles and layer "0". */
export function annotationsOf(drafts: readonly DraftEntity[], locale: SheetLocale): SheetAnnotations {
  return { drafts, layers: [DEFAULT_DRAFT_LAYER], groups: [], book: styleBookOf(undefined, undefined), locale };
}
