/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** `ifcsheet build`: the starting drawing set, or a project's own (#479), as PDF, DXF and handover ZIP (#164). The argument checks and the call, as `run` in `cli.ts` had them before the commands became a registry. */

import { DEFAULT_JOINERY_MAPPING } from '../joinery-mapping.js';
import { wantsJoinerySchedule } from '../joinery-schedule-sheet.js';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { describeTemplateNote, generateDefaultSet, parseSetTemplate, type SetTemplate, type TemplateNoteKey } from '../index.js';
import { localeProblem, resolveLanguage } from '../cli-language.js';
import type { ProjectSchedule } from '../sub-reports.js';
import { sheetDxfFiles } from '../sheet-dxf-files.js';
import { buildHandoverZip, type HandoverPart } from '../handover.js';
import { annotateSetHeadless, annotatedScheduleSheets, setWithRegister, withSchedules, annotationsOf, exportPdf, renewedNote, withDimensionsOf, openModel, paperStepNote, sheetContinuedNote, projectSheetOptionsWithViews, readProjectFile, sheetGraphics, type ProjectFacts } from '../headless.js';
import { readAnnotateSpec, readAnnotationPresets, type AnnotateSpec } from '../exports/annotate.js';
import { annotateWithLabelPreset, labelPresetOfProject, presetLabelsAdded } from '../cli-label-preset.js';
import type { LabelPresetChoice } from '../annotate/views.js';
import { projectTagAllTypes } from '../labels/label-spec-read.js';
import { withTypedProjectName } from '../title-block-fields.js';
import { projectSetOf } from '../project-set.js';
import { nothingToDraw, setStartNotes } from '../set-start-notes.js';
import { listSchedulesOn, listTableText } from '../cli-list.js';
import { PAC_INTERVENTIONS, PAC_MODES, type PacIntervention, type PacMode } from '../pac-set.js';
import { pacPages, pacTemplateFor } from '../cli-pac.js';
import { sheetFormat } from '../units-and-numbers.js';
import { buildStandard, unknownStandardMessage, withTitleBlock } from '../cli-standard.js';
import { DEFAULT_DXF_EXPORT, DXF_HATCHES, DXF_LAYER_SCHEMES, DXF_UNITS, isModelUnits, type DxfExportOptions } from '../dxf-export-options.js';
import { underlayNotes } from '../cli-underlays.js';
import { cutToBook, withBookPages } from '../sheet-books.js';
import { emptyPlanNote, sheetNumbersOf } from '../empty-plan-note.js';
import { type CliIo } from '../cli-command.js';
import { readSheetStatus, SHEET_STATUS_MAX } from '../sheet-status.js';
import { pdfStampsOf, sourceDateEpoch } from '../cli-pdf-stamps.js';
import { EXIT, type CliCommand, failedOn, sayDamage } from '../cli-command.js';

interface BuildArgs {
  model: string;
  out?: string;
  handover?: string;
  pattern?: string;
  dxf?: string;
  /** What a DXF is written for (#831): layers by pen or element, units paper or model. */
  dxfOptions?: DxfExportOptions;
  name?: string;
  template?: string;
  /** The permit project (PAC): its set template, and the opis page first in the PDF. */
  pac?: boolean;
  locale?: string;
  /** With --pac: the works (`PacIntervention`). */
  intervention?: PacIntervention;
  /** With --pac: the permit project (`PacMode`); absent: the --project's, else the full one. */
  pacMode?: PacMode;
  /** A saved project: its list schedules are printed after the build. */
  project?: string;
  includeFarElements?: boolean;
  /** A drawing standard by id (`ro`): its pens and title block layout. */
  standard?: string;
  /** What to annotate before writing (`--annotate=`): all, commands, or a preset of the project. */
  annotate?: string;
  /** A book of the --project (`sheet-books.ts`): only its sheets are printed, in its order. */
  book?: string;
  /** Add the drawing register, on a sheet of its own ahead of the drawings. */
  register?: boolean;
  /** `--per-sheet`: as many drawings on a sheet of a new set as fit. */
  fit?: boolean;
  /** A label preset of the --project, run on every plan (#1076). */
  labelPreset?: string;
  /** The status every sheet prints beside its title block (`sheet-status.ts`); empty: none. Absent: the --project's. */
  status?: string;
}

async function build(args: BuildArgs, io: CliIo): Promise<number> {
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await readFile(args.model));
  } catch (error) {
    io.stderr(`ifcsheet: cannot read ${args.model}: ${(error as NodeJS.ErrnoException).code === 'ENOENT' ? 'no such file' : (error as Error).message}\n`);
    return EXIT.failed;
  }
  let setTemplate: SetTemplate | undefined;
  if (args.template !== undefined) {
    try {
      setTemplate = parseSetTemplate(await readFile(args.template, 'utf8'));
    } catch (error) {
      io.stderr(`ifcsheet: ${args.template} cannot be used as a set template: ${(error as NodeJS.ErrnoException).code === 'ENOENT' ? 'no such file' : (error as Error).message}\n`);
      return EXIT.failed;
    }
  }
  // The project is read first: its graphic standard and title block layout are what the sheets are drawn with.
  let project: ProjectFacts | undefined;
  let presets: ReturnType<typeof readAnnotationPresets> = [];
  let tagAllTypes: ReturnType<typeof projectTagAllTypes> | undefined;
  let labelPreset: LabelPresetChoice | undefined;
  if (args.project !== undefined) {
    let projectText: string;
    try { projectText = await readFile(args.project, 'utf8'); } catch (error) {
      io.stderr(`ifcsheet: cannot read ${args.project}: ${(error as NodeJS.ErrnoException).code === 'ENOENT' ? 'no such file' : (error as Error).message}\n`);
      return EXIT.failed;
    }
    try {
      project = readProjectFile(projectText);
      const json = JSON.parse(projectText) as { annotationPresets?: unknown; annotationTypes?: unknown; labelPresets?: unknown };
      presets = readAnnotationPresets(json.annotationPresets);
      // TAGALL draws with the project's own door and window mark and room tag, as the app does (#842: their gap).
      tagAllTypes = projectTagAllTypes(json.annotationTypes);
      if (args.labelPreset !== undefined) {
        const found = labelPresetOfProject(json, args.labelPreset);
        if (!found.ok) {
          io.stderr(`ifcsheet build --label-preset: ${found.message}.\n`);
          return EXIT.usage;
        }
        if (found.missing.length) io.stderr(`ifcsheet: label preset ${found.choice.preset.name} names label types the project does not have: ${found.missing.join(', ')}; their groups label nothing.\n`);
        labelPreset = found.choice;
      }
    } catch (error) {
      io.stderr(`ifcsheet: ${args.project} cannot be used as a project: ${(error as Error).message}\n`);
      return EXIT.failed;
    }
  }
  // A book (`--book`) prints the project's own set cut down to the book's sheets, so the register, the page numbers and the PDF all read only those.
  if (args.book !== undefined) {
    if (!project || args.pac || setTemplate) {
      io.stderr('ifcsheet build --book prints a book of the --project\'s own drawing set; it needs --project and cannot be combined with --pac or --template.\n');
      return EXIT.usage;
    }
    const cut = cutToBook(project.set.sheets, project.set.books ?? [], args.book, { registerFirst: project.schedules });
    if (!cut.ok) {
      io.stderr(`ifcsheet build --book: ${cut.message}\n`);
      return cut.reason === 'unknown' ? EXIT.usage : EXIT.failed;
    }
    const sheets = cut.sheets;
    project = { ...project, set: { ...project.set, sheets } };
  }
  // The one language of the run: the project's recorded language, else --locale, else Romanian for a PAC submission and English otherwise. It names the sheets and views, and with --pac the PAC words and the opis.
  let annotate: AnnotateSpec | undefined;
  if (args.annotate !== undefined) {
    const spec = readAnnotateSpec(args.annotate, presets);
    if ('error' in spec) {
      io.stderr(`ifcsheet build --annotate: ${spec.error}\n`);
      return EXIT.usage;
    }
    annotate = spec;
  }
  // A label preset runs with TAGALL on the plans (#1076).
  if (labelPreset) annotate = annotateWithLabelPreset(annotate);
  const { language, notes } = resolveLanguage({ project, locale: args.locale, pac: args.pac });
  for (const note of notes) io.stderr(note);
  // The permit project: --pac-mode, else the project file's (the mode the app saved), else the full one.
  const pacMode: PacMode = args.pacMode ?? project?.pacMode ?? 'full';
  if (args.pac) setTemplate = pacTemplateFor(language, pacMode);
  // A permit project is a Romanian one: Ordinul 975/2026 asks for the cartuș F_01, so --pac draws the Romanian standard's
  // title block unless --standard names one (that wins) or the project has a title block of its own.
  const standardId = args.standard ?? (args.pac && language === 'ro' && !project?.titleBlockTemplate ? 'ro' : undefined);
  const standard = buildStandard(standardId, project, language);
  if (!standard) {
    io.stderr(unknownStandardMessage(standardId ?? ''));
    return EXIT.usage;
  }
  for (const note of standard.notes) io.stderr(`${note}\n`);
  const model = await openModel(bytes, { includeFarElements: args.includeFarElements, fileName: basename(args.model) });
  sayDamage(args.model, model, io);
  // The project's own set (#479): its views, sheets, drafts and placed schedules, unless --template or --pac asks for a set of their rules.
  const own = project && !setTemplate ? projectSetOf({ ...project, ...(args.name ? { name: args.name } : {}) }, model) : null;
  if (project) io.stderr(own ? `ifcsheet: printing the drawing set of ${args.project}: ${own.document.sheets.length} sheet${own.document.sheets.length === 1 ? '' : 's'}, ${own.document.views.length} view${own.document.views.length === 1 ? '' : 's'}.\n`
    : project.set.sheets.length > 0 ? `ifcsheet: ${args.pac ? '--pac' : '--template'} lays the sheets out by its rules; the ${project.set.sheets.length} sheets of ${args.project} are not printed.\n`
    : `ifcsheet: ${args.project} holds no drawing set (no sheet); laying out a fresh one.\n`);
  if (args.fit && own) io.stderr('ifcsheet: --per-sheet is for a set made new; the project\'s own sheets stay as they are.\n');
  // SOURCE_DATE_EPOCH stands for "now" in everything the build writes: the date in the title blocks, the PDF's creation date and identifier, the handover's {date}.
  const epoch = sourceDateEpoch(process.env.SOURCE_DATE_EPOCH, io.stderr);
  const now = epoch === undefined ? undefined : epoch * 1000;
  // The notes a sheet prints (a paper stepped up) are in the language of the PAC words.
  const generated = own ?? generateDefaultSet(model, { ...(now === undefined ? {} : { now }), ...(standard.sheetNumbering ? { scheme: standard.sheetNumbering } : {}), ...(args.name ? { name: args.name } : {}), ...(setTemplate ? { setTemplate } : {}), ...(args.fit ? { perSheet: 'fit' } : {}), language, ...(args.pac ? { locale: language } : {}) });
  const set = generated && withTitleBlock(generated, standard);
  if (!set) {
    io.stderr(`ifcsheet: ${args.model} ${nothingToDraw(model)}.\n`);
    return EXIT.failed;
  }
  for (const note of setStartNotes(model, set.notes, language)) io.stderr(`ifcsheet: ${note}\n`);
  // The project's underlays (#457) are printed on the sheets they name. The set built here has its own ids, so one that names a view or sheet this set does not have cannot print: say so.
  const underlays = project?.underlays ?? [];
  // --name is the project's name in the title blocks too (#614): typed, so it wins over the model's.
  const typedTitleBlock = withTypedProjectName(set.document.titleBlock, args.name);
  // --status wins over the project's; a set laid out fresh for a project prints the project's too.
  const status = args.status !== undefined ? readSheetStatus(args.status) : project?.sheetStatus;
  const { sheetStatus: _projects, ...unmarked } = set.document;
  const named = { ...unmarked, ...(typedTitleBlock ? { titleBlock: typedTitleBlock } : {}), ...(status ? { sheetStatus: status } : {}) };
  // A book's sheets carry their page of the book ("Page 2/5") in the built-in title block; a layout of the project's own is left as it is.
  const booked = args.book !== undefined ? withBookPages(named) : named;
  const document = underlays.length > 0 ? { ...booked, underlays } : booked;
  const underlayWarnings = underlayNotes(document, { dxf: Boolean(args.dxf || args.handover) });
  for (const note of underlayWarnings) io.stderr(`${note}\n`);
  // What the project's sheets hold that the engine does not print yet is said, sheet by sheet.
  const extras: Partial<Awaited<ReturnType<typeof projectSheetOptionsWithViews>>> = own && project ? await projectSheetOptionsWithViews(project, model, language, sheetFormat(language, standard.unitsAndNumbers), basename(args.model), (left) => io.stderr(`ifcsheet: ${left.sheet}: ${left.what} not printed yet.\n`)) : {};
  // "Annotate the set" (#707): dimensions and tags on the plans, level marks and door, window and room tags on the elevations and sections, drafted over what the project already drew.
  const format = sheetFormat(language, standard.unitsAndNumbers);
  // A newer version of the model than the project was dimensioned on: its automatic dimensions are measured on this one.
  const measured = await withDimensionsOf(model, { ...set, document }, extras.annotations, project?.modelCount);
  let annotations = measured.annotations;
  for (const view of measured.renewed) io.stderr(`ifcsheet: ${renewedNote(view)}\n`);
  let annotatedSheets = document.sheets;
  let schedules = extras.schedules;
  let placedSchedules: readonly Pick<ProjectSchedule, 'id' | 'kind' | 'name'>[] = own && project ? project.schedules : [];
  if (annotate) {
    const before = annotations?.drafts ?? [];
    const done = await annotateSetHeadless({ model, set: { ...set, document }, choices: annotate.choices, ...(annotate.tagParts ? { tagParts: annotate.tagParts } : {}), ...(tagAllTypes ? { tagAllTypes } : {}), ...(labelPreset ? { labelPreset, modelName: basename(args.model) } : {}), existing: annotations?.drafts ?? [], ...(annotations ? { annotations } : {}), ...(args.pac || setTemplate || args.book !== undefined ? { keepSheets: true } : {}), locale: format });
    annotations = annotations ? { ...annotations, drafts: done.all } : annotationsOf(done.all, format);
    // The drawings stand apart by their annotation, on a larger paper where the one the layout chose is too small (`annotation-layout.ts`).
    annotatedSheets = done.sheets;
    for (const step of done.papers) io.stderr(`ifcsheet: ${paperStepNote(step)}\n`);
    for (const c of done.continued) io.stderr(`ifcsheet: ${sheetContinuedNote(c)}\n`);
    for (const t of done.tight) io.stderr(`ifcsheet: ${t.sheet}: the annotation needs ${Math.ceil(t.need)} mm ${t.direction} and the drawing area has ${Math.floor(t.room)} mm: the scale is kept and the annotation is printed whole, over what is beside it.\n`);
    if (labelPreset) io.stderr(`ifcsheet: label preset ${labelPreset.preset.name}: ${presetLabelsAdded(labelPreset, before, done.all)} labels placed on the plans.\n`);
    for (const view of done.summary.views) io.stderr(`ifcsheet: annotated ${view.name}: ${view.skipped ? 'left out, the view has no drawing' : view.results.map((r) => `${r.command} ${r.outcome === 'added' ? `+${r.added}` : r.outcome === 'already' ? 'complete' : 'nothing to do'}`).join(', ')}\n`);
    // The marks on the plans are read in the door and window schedule: a set with none gets one. A permit's sheets, a template's and a book's are what their rules say.
    if (!args.pac && !setTemplate && args.book === undefined && wantsJoinerySchedule(annotate, own && project ? project.schedules : [])) {
      const added = await annotatedScheduleSheets({ model, modelName: basename(args.model), sheets: annotatedSheets, ...(project ? { project } : {}), ...(document.sheetNumbering ? { scheme: document.sheetNumbering } : {}), language, format, ...(now === undefined ? {} : { now }) });
      if (added) {
        annotatedSheets = [...annotatedSheets, ...added.sheets];
        schedules = withSchedules(schedules, added.schedules);
        placedSchedules = [...placedSchedules, added.schedule];
        io.stderr(`ifcsheet: added ${added.sheets.map((s) => s.number).join(', ')} ${added.sheets[0].name}\n`);
      }
    }
  }
  // The drawing register, last: it lists every sheet the build prints, the ones added above included, so a project's own is read again when a sheet was added.
  if (args.register || annotatedSheets.length !== document.sheets.length) {
    const facts = own && project ? { issues: project.set.issues, revisions: project.set.revisions } : {};
    const register = setWithRegister({ ...facts, sheets: annotatedSheets, schedules: placedSchedules, drafts: annotations?.drafts ?? [], ...(document.titleBlock ? { titleBlock: document.titleBlock } : {}), add: args.register === true, ...(document.sheetNumbering ? { scheme: document.sheetNumbering } : {}), language, ...(now === undefined ? {} : { now }) });
    if (register) {
      annotatedSheets = register.sheets;
      schedules = withSchedules(schedules, { tables: new Map(), pages: new Map([[register.id, register.pager]]), ids: new Set([register.id]), locale: format });
      if (args.register) io.stderr(register.added ? `ifcsheet: added ${register.added.number} ${register.added.name}\n` : 'ifcsheet: the project has its drawing register on a sheet already; --register adds no second one.\n');
    }
  }
  const dxfWanted = args.dxfOptions ?? DEFAULT_DXF_EXPORT;
  const sheets = await sheetGraphics({ ...set, document: { ...document, sheets: annotatedSheets } }, model, { ...(standard.pens ? { pens: standard.pens } : {}), locale: language, ...(project?.materials ? { materials: project.materials } : {}), ...(project?.unitsAndNumbers ? { units: project.unitsAndNumbers } : {}), language, ...(project || standard.openingLines ? { joinery: { ...(project ?? { joineryTypes: [], joineryMapping: DEFAULT_JOINERY_MAPPING }), ...(standard.openingLines ? { openingLines: standard.openingLines } : {}) } } : {}), ...extras, ...(annotations ? { annotations } : {}), ...(schedules ? { schedules } : {}), dxf: { byElement: dxfWanted.layers === 'element', modelFrames: isModelUnits(dxfWanted.units), hatchPatterns: Boolean(args.dxf || args.handover) && dxfWanted.hatches !== 'strokes' }, onEmptyView: (view, why) => io.stderr(`${emptyPlanNote(sheetNumbersOf(document, view), view, language, why)}\n`) });
  // The DXF is written through the project's CAD layer standard and line types, as the app's is (#619).
  // A working file per view (`sheetDxfFiles`) is named by its view.
  const viewName = (id: string) => set.document.views.find((v) => v.id === id)?.name;
  const dxfOptions = { ...(project?.set.cadLayers ? { cadLayers: project.set.cadLayers } : {}), lineTypes: project?.set.lineTypes ?? [], ...(args.dxfOptions ?? {}) };
  const pdf = await exportPdf(args.pac ? pacPages(sheets, set, language, args.intervention, pacMode) : sheets, { title: set.document.name, ...pdfStampsOf(set.document.name, process.env.SOURCE_DATE_EPOCH) });
  // What the template's rules met in this model (the other notes are the app's to show).
  for (const note of set.notes) if (note.key.startsWith('setTemplate.')) io.stdout(`${describeTemplateNote({ key: note.key as TemplateNoteKey, params: note.params }, language)}\n`);
  if (args.out) {
    await mkdir(resolve(args.out, '..'), { recursive: true });
    await writeFile(args.out, pdf);
    io.stdout(`${args.out}: ${sheets.length} sheet${sheets.length === 1 ? '' : 's'} (${set.document.name})\n`);
  }
  if (args.handover) {
    // The same builder as the app's package (`handover.ts`): a schedule placed on a sheet is in the PDF and the DXFs; there is no register file to add.
    const tokens = { project: set.document.name, date: (now === undefined ? new Date() : new Date(now)).toISOString().slice(0, 10) };
    const parts: HandoverPart[] = [
      { kind: 'pdf', extension: 'pdf', tokens: { ...tokens, sheet: set.document.name }, data: pdf },
      ...sheets.flatMap((sheet) => sheetDxfFiles(sheet, dxfOptions, new Set(), viewName).map((f) => ({ kind: 'dxf' as const, extension: 'dxf', tokens: { ...tokens, number: sheet.number, sheet: f.viewId ? `${sheet.name} ${viewName(f.viewId) ?? f.viewId}` : sheet.name }, data: f.data }))),
      // The model as it was given: an .ifczip goes in under its own name, not as an .ifc no program would open.
      { kind: 'ifc', extension: bytes[0] === 0x50 && bytes[1] === 0x4b ? 'ifczip' : 'ifc', tokens: { ...tokens, sheet: basename(args.model).replace(/\.ifc(zip)?$/i, '') }, data: bytes },
    ];
    const built = buildHandoverZip(args.pattern, parts);
    await mkdir(resolve(args.handover, '..'), { recursive: true });
    await writeFile(args.handover, built.zip);
    io.stdout(`${args.handover}: ${built.files.length} files\n`);
    for (const f of built.files) io.stdout(`  ${f.name}\n`);
  }
  if (args.dxf) {
    await mkdir(args.dxf, { recursive: true });
    const used = new Set<string>();
    for (const sheet of sheets) {
      for (const f of sheetDxfFiles(sheet, dxfOptions, used, viewName)) {
        const file = join(args.dxf, f.fileName);
        await writeFile(file, f.data);
        io.stdout(`${file}\n`);
      }
    }
  }
  if (project) {
    // The project's list schedules are printed as text too, the table `ifcsheet list` gives.
    try {
      for (const { table } of listSchedulesOn(model, project.schedules, language, basename(args.model), project.classificationMappings)) io.stdout(`\n${listTableText(table, sheetFormat(language, standard.unitsAndNumbers))}`);
    } catch (error) {
      io.stderr(`ifcsheet: ${args.project} cannot be used as a project: ${(error as Error).message}\n`);
      return EXIT.failed;
    }
  }
  return EXIT.ok;
}

export const buildCommand: CliCommand = {
  name: 'build',
  usageRank: 100,
  usage: `  ifcsheet build <model.ifc> [--out <set.pdf>] [--dxf <dir> [--dxf-layers <pen|element>] [--dxf-units <paper|model|model-mm>] [--dxf-hatches <pattern|strokes>]] [--handover <package.zip>] [--pattern <file names>] [--name <project name>] [--template <office.bvset> | --pac [--pac-mode <full|rural>]] [--project <file>] [--standard <id>] [--locale <ro|en>] [--include-far-elements] [--annotate[=<all|dimension,tag,level|preset>]] [--label-preset <name>] [--register] [--per-sheet <two|fit>] [--book <name>] [--status <text>]`,
  helpRank: 100,
  help: `  build   Lay out the starting drawing set of the model (a plan per level, the
          elevations, the proposed sections) and write it as one PDF, a page per
          sheet. With --dxf, also write one DXF per sheet into that directory: --dxf-layers element
          puts each element class on its own AIA-style layer (A-WALL-EXTR, A-DOOR, A-GLAZ, A-ANNO-DIMS...), --dxf-units model writes
          each view at its model size in metres (a CAD working file) instead of paper millimetres, and
          --dxf-units model-mm the same in millimetres. In model units a sheet of several views is one file per view,
          named by the sheet and the view (A-101_Ground_floor.dxf). A cut face's material pattern is one HATCH of the
          pattern; --dxf-hatches strokes writes the lines the sheet draws it with instead, for a CAD program that shows
          no HATCH pattern (FreeCAD 1.1.3 imports the file and shows none).
          With --template, the sheets are made by the rules of a set template (a .bvset file
          saved from a project) instead: the same plan-per-storey, elevation and section
          rules the app applies, a rule the model cannot meet skipped and said.
          With --pac, the sheets are the permit project's (PAC, Legea 169/2026 Anexa 2: plans, facades, sections) and the
          one PDF opens with the opis page: the contents Anexa 2 lists, each with its point and whether the file holds it.
          The sheets and views (and with --pac the opis) are in the language the project records, else --locale
          (ro or en), else English (Romanian with --pac).
          A --project saved in the app's simplified mode (or --pac-mode rural) builds Anexa 3's sheets instead (1:50 on A3, a
          larger paper for a larger drawing, said on the sheet), without the opis, which is Anexa 2's.
          With --project, the sheets are the project's own when it holds any (its views, its sheets with the
          viewports where they were put, the dimensions and texts drawn on the views, the schedules placed: lists, rooms, bill of
          quantities, drawing register);
          a project with no sheet gets the starting set. Which one is printed is said on stderr.
          With --annotate, the dimension strings, tags and level marks of "Annotate the set" are drafted on the views first (see Options),
          and a set that marks its doors and windows and has no schedule of them gets one, on a sheet of its own (A-601); not with --pac, --template or --book.
          With --register, the drawing register (number, title, scale, revision and date of every sheet) is added on a sheet of its
          own ahead of the drawings (A-000); not with --pac, whose opis lists the sheets, nor with --book.
          With --label-preset, a label preset of the --project labels the elements its groups match on every plan, as
          LABELALL does in the app (a condition's value may hold * and ?: GE* takes every value that starts with GE).`,
  async run(rest, values, io) {
    if (values.csv || values.detail) {
      io.stderr('ifcsheet build has no --csv or --detail; they are options of boq and rooms.\n');
      return EXIT.usage;
    }
    const badLocale = localeProblem(values.locale);
    if (badLocale) {
      io.stderr(badLocale);
      return EXIT.usage;
    }
    if (values.json) {
      io.stderr('ifcsheet build has no --json; it is an option of check.\n');
      return EXIT.usage;
    }
    if (values.schedule !== undefined) {
      io.stderr('ifcsheet build has no --schedule; it is an option of list.\n');
      return EXIT.usage;
    }
    const intervention = PAC_INTERVENTIONS.find((i) => i === values.intervention);
    if (values.intervention !== undefined && (!values.pac || !intervention)) {
      io.stderr(values.pac ? `ifcsheet build --intervention is one of ${PAC_INTERVENTIONS.join(', ')}.\n` : 'ifcsheet build has --intervention only with --pac.\n');
      return EXIT.usage;
    }
    const pacMode = PAC_MODES.find((m) => m === values['pac-mode']);
    if (values['pac-mode'] !== undefined && (!values.pac || !pacMode)) {
      io.stderr(values.pac ? `ifcsheet build --pac-mode is one of ${PAC_MODES.join(', ')}.\n` : 'ifcsheet build has --pac-mode only with --pac.\n');
      return EXIT.usage;
    }
    if (values.pac && values.template !== undefined) {
      io.stderr('ifcsheet build --pac sets the sheets itself; it cannot be combined with --template.\n');
      return EXIT.usage;
    }
    if (values.register && (values.pac || values.book !== undefined)) {
      io.stderr(`ifcsheet build --register cannot be combined with ${values.pac ? '--pac, whose opis lists the sheets' : "--book, which prints the project's own sheets"}.\n`);
      return EXIT.usage;
    }
    if (values['per-sheet'] !== undefined && (values.pac || values.template !== undefined || values.book !== undefined)) {
      io.stderr('ifcsheet build --per-sheet is for the starting set; it cannot be combined with --pac, --template or --book.\n');
      return EXIT.usage;
    }
    const layers = DXF_LAYER_SCHEMES.find((l) => l === values['dxf-layers']);
    const units = DXF_UNITS.find((u) => u === values['dxf-units']);
    const hatches = DXF_HATCHES.find((h) => h === values['dxf-hatches']);
    if ((values['dxf-layers'] !== undefined && !layers) || (values['dxf-units'] !== undefined && !units) || (values['dxf-hatches'] !== undefined && !hatches)) {
      io.stderr(`ifcsheet build --dxf-layers is one of ${DXF_LAYER_SCHEMES.join(', ')}, --dxf-units one of ${DXF_UNITS.join(', ')} and --dxf-hatches one of ${DXF_HATCHES.join(', ')}.\n`);
      return EXIT.usage;
    }
    if ((layers || units || hatches) && !values.dxf && !values.handover) {
      io.stderr('ifcsheet build has --dxf-layers, --dxf-units and --dxf-hatches only with --dxf or --handover.\n');
      return EXIT.usage;
    }
    const dxfOptions: DxfExportOptions | undefined = layers || units || hatches ? { ...DEFAULT_DXF_EXPORT, ...(layers ? { layers } : {}), ...(units ? { units } : {}), ...(hatches ? { hatches } : {}) } : undefined;
    if (values['label-preset'] !== undefined && !values.project) {
      io.stderr('ifcsheet build --label-preset runs a label preset of the --project; it needs --project.\n');
      return EXIT.usage;
    }
    if (values.status !== undefined && [...values.status.trim()].length > SHEET_STATUS_MAX) {
      io.stderr(`ifcsheet build --status is at most ${SHEET_STATUS_MAX} characters: a few words such as "For tender".\n`);
      return EXIT.usage;
    }
    if (rest.length !== 1 || (!values.out && !values.handover)) {
      io.stderr(`ifcsheet build needs one model and --out or --handover: ifcsheet build <model.ifc> --out <set.pdf>\n`);
      return EXIT.usage;
    }
    try {
      return await build({ ...(dxfOptions ? { dxfOptions } : {}), model: rest[0], out: values.out, handover: values.handover, pattern: values.pattern, dxf: values.dxf, name: values.name, template: values.template, project: values.project, ...(values.annotate !== undefined ? { annotate: values.annotate } : {}), ...(values.book !== undefined ? { book: values.book } : {}), ...(values['label-preset'] !== undefined ? { labelPreset: values['label-preset'] } : {}), ...(values.status !== undefined ? { status: values.status } : {}), ...(values.register ? { register: true } : {}), ...(values['per-sheet'] === 'fit' ? { fit: true } : {}), includeFarElements: values['include-far-elements'] === true, pac: values.pac === true, locale: values.locale, ...(intervention ? { intervention } : {}), ...(pacMode ? { pacMode } : {}), ...(values.standard !== undefined ? { standard: values.standard } : {}) }, io);
    } catch (error) {
      return failedOn('build', rest[0], error, io);
    }
  },
};
