/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The sheets the drawing check reads (#994), drawn from a model that is already open: a project's own set, or the model's starting
 * set, as `ifcsheet build` draws them, with the drafts they print and a way to draw them again with other drafts (what a fix is
 * proved on). The one drawing for every caller of the check: `ifcsheet check-drawings` opens the model from its file and calls
 * `drawForCheck`; the app hands over its own parsed model and the project file it would save and calls `drawProjectForCheck`. So the
 * same project on the same model gives the check the same sheets wherever it is run. No file is read or written here.
 *
 * With several models open (`linked`, `joinModels`), the views are cut from all of them at once, as the app draws them: every
 * model's elements, an element's style and symbol read in its own model. The schedules still list the host model alone, which is
 * said through `onLeftOut` for each one a sheet shows; the title block, the north and the project's name are the host's. With
 * several models open and only one of them shown, the app draws its plans as it draws several (none scoped to one model's
 * storeys), so that one is handed over joined too (`linked` empty), and the check's plans are the app's.
 */

import { DEFAULT_JOINERY_MAPPING } from './joinery-mapping.js';
import { generateDefaultSet } from './default-set.js';
import type { DrawingsPerSheet } from './set-pack.js';
import { resolveLanguage } from './cli-language.js';
import { buildStandard, withTitleBlock, type BuildStandard } from './cli-standard.js';
import { annotateSetHeadless, annotationsOf } from './annotate/headless.js';
import { readAnnotationPresets, type AnnotationPreset } from './annotate/presets.js';
import type { AnnotateSpec } from './annotate/spec.js';
import type { DraftEntity } from './draft-types.js';
import { projectTagAllTypes } from './labels/label-spec-read.js';
import { joinModels, type JoinedModels, type ModelPart } from './joined-models.js';
import { modelOfStores, type OpenedModel } from './model.js';
import type { NameLanguage } from './names.js';
import { readProjectFile, type ProjectFacts } from './project-read.js';
import { projectSetOf } from './project-set.js';
import { withDimensionsOf } from './annotate/renew.js';
import { projectSheetOptionsWithViews, type LeftOut } from './project-sheets.js';
import { sheetGraphics, type DrawTurn } from './set-sheets.js';
import type { SheetGraphic } from './sheet-graphic.js';
import type { SheetSchedules } from './sheet-schedules.js';
import { withTypedProjectName } from './title-block-fields.js';
import { sheetFormat } from './units-and-numbers.js';

export { joinModels, modelOfStores, type DrawTurn, type JoinedModels, type ModelPart, type OpenedModel };

export interface DrawnForCheck {
  sheets: SheetGraphic[];
  language: NameLanguage;
  /** The drafts the sheets print (the project's, and with an annotate spec the annotated ones). */
  drafts: DraftEntity[];
  /** The sheets drawn again with other drafts (a fix is proved on them), with the caller's turn between views and sheets. */
  redraw: (drafts: readonly DraftEntity[], turn?: DrawTurn) => Promise<SheetGraphic[]>;
}

/** What the check reads of a project file besides the project itself. */
export interface CheckProject {
  project: ProjectFacts;
  presets: AnnotationPreset[];
  tagAllTypes: ReturnType<typeof projectTagAllTypes>;
}

/** A project file's text as the check reads it. Throws, with the app's wording, for a text that is not a project file. */
export function readCheckProject(text: string): CheckProject {
  const project = readProjectFile(text);
  const json = JSON.parse(text) as { annotationPresets?: unknown; annotationTypes?: unknown };
  return { project, presets: readAnnotationPresets(json.annotationPresets), tagAllTypes: projectTagAllTypes(json.annotationTypes) };
}

export interface DrawForCheckInput {
  /** The model; with `joined`, the host among the models (its own store and ids). */
  model: OpenedModel;
  /**
   * The models drawn together, `model` among them as the host (`joinModels`): the set is laid out on them all and every view is cut
   * from them all. Absent: `model` alone, as `ifcsheet check-drawings` reads one file. `annotate` still annotates `model` alone.
   */
  joined?: JoinedModels;
  /** The model's file name, as the title block and the schedules name it. */
  modelName: string;
  /** The project whose set is drawn; absent: the model's starting set. */
  project?: ProjectFacts;
  tagAllTypes?: CheckProject['tagAllTypes'];
  /** Annotate the set first (`ifcsheet check-drawings --annotate`). */
  annotate?: AnnotateSpec;
  /** How many drawings a sheet of a starting set holds (`ifcsheet check-drawings --per-sheet`). */
  perSheet?: DrawingsPerSheet;
  language: NameLanguage;
  standard: BuildStandard;
  /** What the project holds that the sheets do not print yet. */
  onLeftOut?: (left: LeftOut) => void;
  /** The caller's turn between two views and between two sheets of the first drawing (`DrawTurn`); what it throws stops it. */
  turn?: DrawTurn;
}

/** The sheets as `build` draws them; null when the model has no geometry to lay a set out on. */
export async function drawForCheck({ model, joined, modelName, project, tagAllTypes, annotate, perSheet, language, standard, onLeftOut, turn }: DrawForCheckInput): Promise<DrawnForCheck | null> {
  // What the set is laid out on and cut from: the models joined, else the one model.
  const drawnFrom = joined?.whole ?? model;
  const own = project ? projectSetOf({ ...project }, drawnFrom) : null;
  const generated = own ?? generateDefaultSet(drawnFrom, { ...(perSheet ? { perSheet } : {}), ...(standard.sheetNumbering ? { scheme: standard.sheetNumbering } : {}), language });
  const set = generated && withTitleBlock(generated, standard);
  if (!set) return null;
  const typed = withTypedProjectName(set.document.titleBlock, undefined);
  const document = typed ? { ...set.document, titleBlock: typed } : set.document;
  const format = sheetFormat(language, standard.unitsAndNumbers);
  const extras: Partial<Awaited<ReturnType<typeof projectSheetOptionsWithViews>>> = own && project ? await projectSheetOptionsWithViews(project, model, language, format, modelName, onLeftOut) : {};
  if (joined && own && project && onLeftOut) schedulesOfHostAlone(project, extras.schedules, onLeftOut);
  // The dimensions are checked as `build` prints them: measured on this model, not on the version they were placed on.
  let annotations = (joined ? extras : await withDimensionsOf(model, { ...set, document }, extras.annotations, project?.modelCount)).annotations;
  let sheets = document.sheets;
  if (annotate) {
    const done = await annotateSetHeadless({ model, set: { ...set, document }, choices: annotate.choices, ...(annotate.tagParts ? { tagParts: annotate.tagParts } : {}), ...(tagAllTypes ? { tagAllTypes } : {}), existing: annotations?.drafts ?? [], ...(annotations ? { annotations } : {}), locale: format });
    annotations = annotations ? { ...annotations, drafts: done.all } : annotationsOf(done.all, format);
    sheets = done.sheets;
  }
  const drawWith = (drafts: readonly DraftEntity[] | undefined, between: DrawTurn | undefined): Promise<SheetGraphic[]> => {
    const drawn = drafts && annotations ? { ...annotations, drafts: [...drafts] } : annotations;
    return sheetGraphics({ ...set, document: { ...document, sheets } }, drawnFrom, { ...(joined ? { joined } : {}), ...(standard.pens ? { pens: standard.pens } : {}), locale: language, ...(project?.materials ? { materials: project.materials } : {}), ...(project?.unitsAndNumbers ? { units: project.unitsAndNumbers } : {}), language, ...(project || standard.openingLines ? { joinery: { ...(project ?? { joineryTypes: [], joineryMapping: DEFAULT_JOINERY_MAPPING }), ...(standard.openingLines ? { openingLines: standard.openingLines } : {}) } } : {}), ...extras, ...(drawn ? { annotations: drawn } : {}), ...(between ? { turn: between } : {}) });
  };
  return { sheets: await drawWith(undefined, turn), language, drafts: [...(annotations?.drafts ?? [])], redraw: (drafts, between) => drawWith(drafts, between) };
}

/**
 * Says, for each schedule a sheet prints (`printed`), that it lists the host model alone: the other models' rows are not printed yet,
 * so the check did not see them. A schedule the sheets do not print at all is already said to be left out, whole
 * (`projectSheetOptions`), and is not said again.
 */
function schedulesOfHostAlone(project: ProjectFacts, printed: SheetSchedules | undefined, onLeftOut: (left: LeftOut) => void): void {
  const said = new Set<string>();
  for (const sheet of project.set.sheets) {
    for (const vp of sheet.viewports ?? []) {
      // The drawing register lists the set's own sheets, not a model.
      const schedule = project.schedules.find((s) => s.id === vp.viewId && s.kind !== 'register');
      if (!schedule || !(printed?.tables.has(schedule.id) || printed?.pages?.has(schedule.id)) || said.has(`${sheet.id}\n${schedule.id}`)) continue;
      said.add(`${sheet.id}\n${schedule.id}`);
      onLeftOut({ sheet: `${sheet.number} ${sheet.name}`.trim(), what: `the rows of the linked models in the ${schedule.kind} schedule "${schedule.name}"` });
    }
  }
}

export interface DrawProjectForCheckInput {
  /** The model; with `linked`, the host among the models open. */
  model: OpenedModel;
  modelName: string;
  /** What is added to `model`'s express ids when it is drawn with `linked` (`ModelPart.idOffset`); default 0. Read only with `linked`. */
  idOffset?: number;
  /**
   * The other models open with `model`, each opened by itself and meshed in `model`'s frame. Absent: `model` alone, as `ifcsheet
   * check-drawings` reads one file, its plans scoped to the storey they cut. Present, even empty: `model` is one of several models
   * open (the others hidden when it is empty), drawn joined with these as the app draws several: no plan is scoped to one model's
   * storeys (the app scopes a plan only with one model loaded, `useDrawingGeneration`).
   */
  linked?: readonly ModelPart[];
  /** The project file's text (what the app saves and `--project` reads). */
  projectText: string;
  onLeftOut?: (left: LeftOut) => void;
  /** The caller's turn between two views and between two sheets (`DrawTurn`). */
  turn?: DrawTurn;
}

/**
 * A project file's own set on `model`, as `ifcsheet check-drawings <model> --project <file>` draws it: in the project's language
 * (else English), with the project's standard. Null when the project holds no sheet or the model has no geometry. Throws for a text
 * that is not a project file.
 */
export async function drawProjectForCheck({ model, modelName, idOffset, linked, projectText, onLeftOut, turn }: DrawProjectForCheckInput): Promise<DrawnForCheck | null> {
  const { project, tagAllTypes } = readCheckProject(projectText);
  const standard = buildStandard(undefined, project);
  if (!standard) return null;
  const joined = linked ? joinModels({ model, name: modelName, idOffset: idOffset ?? 0 }, linked) : undefined;
  if (!projectSetOf({ ...project }, joined?.whole ?? model)) return null;
  return drawForCheck({ model, ...(joined ? { joined } : {}), modelName, project, tagAllTypes, language: resolveLanguage({ project }).language, standard, ...(onLeftOut ? { onLeftOut } : {}), ...(turn ? { turn } : {}) });
}
