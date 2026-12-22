/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The sheets the drawing check reads (#994), drawn from a model that is already open: a project's own set, or the model's starting
 * set, as `ifcsheet build` draws them, with the drafts they print and a way to draw them again with other drafts (what a fix is
 * proved on). The one drawing for every caller of the check: `ifcsheet check-drawings` opens the model from its file and calls
 * `drawForCheck`; the app hands over its own parsed model and the project file it would save and calls `drawProjectForCheck`. So the
 * same project on the same model gives the check the same sheets wherever it is run. No file is read or written here.
 */

import { DEFAULT_JOINERY_MAPPING } from './joinery-mapping.js';
import { generateDefaultSet } from './default-set.js';
import { resolveLanguage } from './cli-language.js';
import { buildStandard, withTitleBlock, type BuildStandard } from './cli-standard.js';
import { annotateSetHeadless, annotationsOf } from './annotate/headless.js';
import { readAnnotationPresets, type AnnotationPreset } from './annotate/presets.js';
import type { AnnotateSpec } from './annotate/spec.js';
import type { DraftEntity } from './draft-types.js';
import { projectTagAllTypes } from './labels/label-spec-read.js';
import { modelOfStores, type OpenedModel } from './model.js';
import type { NameLanguage } from './names.js';
import { readProjectFile, type ProjectFacts } from './project-read.js';
import { projectSetOf } from './project-set.js';
import { projectSheetOptionsWithViews, type LeftOut } from './project-sheets.js';
import { sheetGraphics, type DrawTurn } from './set-sheets.js';
import type { SheetGraphic } from './sheet-graphic.js';
import { withTypedProjectName } from './title-block-fields.js';
import { sheetFormat } from './units-and-numbers.js';

export { modelOfStores, type DrawTurn, type OpenedModel };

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
  model: OpenedModel;
  /** The model's file name, as the title block and the schedules name it. */
  modelName: string;
  /** The project whose set is drawn; absent: the model's starting set. */
  project?: ProjectFacts;
  tagAllTypes?: CheckProject['tagAllTypes'];
  /** Annotate the set first (`ifcsheet check-drawings --annotate`). */
  annotate?: AnnotateSpec;
  language: NameLanguage;
  standard: BuildStandard;
  /** What the project holds that the sheets do not print yet. */
  onLeftOut?: (left: LeftOut) => void;
  /** The caller's turn between two views and between two sheets of the first drawing (`DrawTurn`); what it throws stops it. */
  turn?: DrawTurn;
}

/** The sheets as `build` draws them; null when the model has no geometry to lay a set out on. */
export async function drawForCheck({ model, modelName, project, tagAllTypes, annotate, language, standard, onLeftOut, turn }: DrawForCheckInput): Promise<DrawnForCheck | null> {
  const own = project ? projectSetOf({ ...project }, model) : null;
  const generated = own ?? generateDefaultSet(model, { ...(standard.sheetNumbering ? { scheme: standard.sheetNumbering } : {}), language });
  const set = generated && withTitleBlock(generated, standard);
  if (!set) return null;
  const typed = withTypedProjectName(set.document.titleBlock, undefined);
  const document = typed ? { ...set.document, titleBlock: typed } : set.document;
  const format = sheetFormat(language, standard.unitsAndNumbers);
  const extras: Partial<Awaited<ReturnType<typeof projectSheetOptionsWithViews>>> = own && project ? await projectSheetOptionsWithViews(project, model, language, format, modelName, onLeftOut) : {};
  let annotations = extras.annotations;
  let sheets = document.sheets;
  if (annotate) {
    const done = await annotateSetHeadless({ model, set: { ...set, document }, choices: annotate.choices, ...(annotate.tagParts ? { tagParts: annotate.tagParts } : {}), ...(tagAllTypes ? { tagAllTypes } : {}), existing: annotations?.drafts ?? [], ...(annotations ? { annotations } : {}), locale: format });
    annotations = annotations ? { ...annotations, drafts: done.all } : annotationsOf(done.all, format);
    sheets = done.sheets;
  }
  const drawWith = (drafts: readonly DraftEntity[] | undefined, between: DrawTurn | undefined): Promise<SheetGraphic[]> => {
    const drawn = drafts && annotations ? { ...annotations, drafts: [...drafts] } : annotations;
    return sheetGraphics({ ...set, document: { ...document, sheets } }, model, { ...(standard.pens ? { pens: standard.pens } : {}), locale: language, ...(project?.materials ? { materials: project.materials } : {}), ...(project?.unitsAndNumbers ? { units: project.unitsAndNumbers } : {}), language, ...(project || standard.openingLines ? { joinery: { ...(project ?? { joineryTypes: [], joineryMapping: DEFAULT_JOINERY_MAPPING }), ...(standard.openingLines ? { openingLines: standard.openingLines } : {}) } } : {}), ...extras, ...(drawn ? { annotations: drawn } : {}), ...(between ? { turn: between } : {}) });
  };
  return { sheets: await drawWith(undefined, turn), language, drafts: [...(annotations?.drafts ?? [])], redraw: (drafts, between) => drawWith(drafts, between) };
}

export interface DrawProjectForCheckInput {
  model: OpenedModel;
  modelName: string;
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
export async function drawProjectForCheck({ model, modelName, projectText, onLeftOut, turn }: DrawProjectForCheckInput): Promise<DrawnForCheck | null> {
  const { project, tagAllTypes } = readCheckProject(projectText);
  const standard = buildStandard(undefined, project);
  if (!standard) return null;
  if (!projectSetOf({ ...project }, model)) return null;
  return drawForCheck({ model, modelName, project, tagAllTypes, language: resolveLanguage({ project }).language, standard, ...(onLeftOut ? { onLeftOut } : {}), ...(turn ? { turn } : {}) });
}
