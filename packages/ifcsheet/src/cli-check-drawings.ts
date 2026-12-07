/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * `ifcsheet check-drawings` (#994): the sheets of a model, or of its project, drawn as `ifcsheet build` draws them (with `--annotate`
 * annotated first), and the drafting faults the drawing check finds on them. The drawing is the one `build` writes; nothing is written.
 */

import { readFile } from 'node:fs/promises';
import { DEFAULT_JOINERY_MAPPING } from './joinery-mapping.js';
import { generateDefaultSet } from './default-set.js';
import { commandLanguage } from './cli-language.js';
import { EXIT, type CliIo } from './cli-command.js';
import { buildStandard, unknownStandardMessage, withTitleBlock } from './cli-standard.js';
import { annotateSetHeadless, annotationsOf, openModel, projectSheetOptionsWithViews, readProjectFile, sheetGraphics, type ProjectFacts, type SheetGraphic } from './headless.js';
import type { DraftEntity } from './draft-types.js';
import { readAnnotateSpec, readAnnotationPresets, type AnnotateSpec } from './exports/annotate.js';
import { projectTagAllTypes } from './labels/label-spec-read.js';
import { projectSetOf } from './project-set.js';
import { sheetFormat } from './units-and-numbers.js';
import { withTypedProjectName } from './title-block-fields.js';
import { basename } from 'node:path';

export interface DrawnForCheck {
  sheets: SheetGraphic[];
  language: 'en' | 'ro';
  /** The drafts the sheets print (the project's, and with `--annotate` the annotated ones). */
  drafts: DraftEntity[];
  /** The sheets drawn again with other drafts (`--fix` proves a fix on them). */
  redraw: (drafts: readonly DraftEntity[]) => Promise<SheetGraphic[]>;
}

const unreadable = (file: string, error: unknown): string => `ifcsheet: cannot read ${file}: ${(error as NodeJS.ErrnoException).code === 'ENOENT' ? 'no such file' : (error as Error).message}\n`;

/** The sheets as `build` draws them, or the exit code to leave with (its message already said). */
export async function drawnForCheck(args: { model: string; project?: string; annotate?: string; locale?: string; includeFarElements: boolean }, io: CliIo): Promise<DrawnForCheck | number> {
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await readFile(args.model));
  } catch (error) {
    io.stderr(unreadable(args.model, error));
    return EXIT.failed;
  }
  let project: ProjectFacts | undefined;
  let presets: ReturnType<typeof readAnnotationPresets> = [];
  let tagAllTypes: ReturnType<typeof projectTagAllTypes> | undefined;
  if (args.project !== undefined) {
    let text: string;
    try { text = await readFile(args.project, 'utf8'); } catch (error) {
      io.stderr(unreadable(args.project, error));
      return EXIT.failed;
    }
    try {
      project = readProjectFile(text);
      const json = JSON.parse(text) as { annotationPresets?: unknown; annotationTypes?: unknown };
      presets = readAnnotationPresets(json.annotationPresets);
      tagAllTypes = projectTagAllTypes(json.annotationTypes);
    } catch (error) {
      io.stderr(`ifcsheet: ${args.project} cannot be used as a project: ${(error as Error).message}\n`);
      return EXIT.failed;
    }
  }
  let annotate: AnnotateSpec | undefined;
  if (args.annotate !== undefined) {
    const spec = readAnnotateSpec(args.annotate, presets);
    if ('error' in spec) {
      io.stderr(`ifcsheet check-drawings --annotate: ${spec.error}\n`);
      return EXIT.usage;
    }
    annotate = spec;
  }
  const language = commandLanguage({ ...(project ? { project } : {}), ...(args.locale !== undefined ? { locale: args.locale } : {}) }, io);
  const standard = buildStandard(undefined, project);
  if (!standard) {
    io.stderr(unknownStandardMessage(''));
    return EXIT.usage;
  }
  const model = await openModel(bytes, { includeFarElements: args.includeFarElements, fileName: basename(args.model) });
  const own = project ? projectSetOf({ ...project }, model) : null;
  const generated = own ?? generateDefaultSet(model, { ...(standard.sheetNumbering ? { scheme: standard.sheetNumbering } : {}), language });
  const set = generated && withTitleBlock(generated, standard);
  if (!set) {
    io.stderr(`ifcsheet: ${args.model} has no geometry to lay a drawing set out on.\n`);
    return EXIT.failed;
  }
  const typed = withTypedProjectName(set.document.titleBlock, undefined);
  const document = typed ? { ...set.document, titleBlock: typed } : set.document;
  const extras: Partial<Awaited<ReturnType<typeof projectSheetOptionsWithViews>>> = own && project ? await projectSheetOptionsWithViews(project, model, language, sheetFormat(language, standard.unitsAndNumbers), basename(args.model), (left) => io.stderr(`ifcsheet: ${left.sheet}: ${left.what} not printed yet.\n`)) : {};
  const format = sheetFormat(language, standard.unitsAndNumbers);
  let annotations = extras.annotations;
  let sheets = document.sheets;
  if (annotate) {
    const done = await annotateSetHeadless({ model, set: { ...set, document }, choices: annotate.choices, ...(annotate.tagParts ? { tagParts: annotate.tagParts } : {}), ...(tagAllTypes ? { tagAllTypes } : {}), existing: annotations?.drafts ?? [], ...(annotations ? { annotations } : {}), locale: format });
    annotations = annotations ? { ...annotations, drafts: done.all } : annotationsOf(done.all, format);
    sheets = done.sheets;
  }
  const drawWith = (drafts: readonly DraftEntity[] | undefined): Promise<SheetGraphic[]> => {
    const own = drafts && annotations ? { ...annotations, drafts: [...drafts] } : annotations;
    return sheetGraphics({ ...set, document: { ...document, sheets } }, model, { ...(standard.pens ? { pens: standard.pens } : {}), locale: language, ...(project?.materials ? { materials: project.materials } : {}), ...(project?.unitsAndNumbers ? { units: project.unitsAndNumbers } : {}), language, ...(project || standard.openingLines ? { joinery: { ...(project ?? { joineryTypes: [], joineryMapping: DEFAULT_JOINERY_MAPPING }), ...(standard.openingLines ? { openingLines: standard.openingLines } : {}) } } : {}), ...extras, ...(own ? { annotations: own } : {}) });
  };
  return { sheets: await drawWith(undefined), language, drafts: [...(annotations?.drafts ?? [])], redraw: (drafts) => drawWith(drafts) };
}
