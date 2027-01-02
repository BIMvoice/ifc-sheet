/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A saved IfcSheet project (`.ifclite-project.json`) read for the checks that run outside the app (#260): the
 * schedules and their sub-reports, and the joinery catalogue and symbol mapping the schedules' rows depend on.
 * `ifcsheet check --project` and `ifcsheet_check_readiness` build the same findings from it as the app does.
 *
 * Reads only what the checks and the build use. The graphic standard and the title block layout are read for `ifcsheet build`
 * (`graphicStandard`, `titleBlockTemplate`, and the title block's typed values, mapping and parameters), and so is the drawing set
 * (`set`: the views, sheets, drafts and their styles, #479), which the build prints; the sheets are also read as far as the title block's
 * fit needs (`project-title-block-fit.ts`). Everything read is read as the app reads it
 * (`readSchedule`, `readJoinerySpec`, `readJoineryMapping`, and the set's readers in `project-set.ts` are the app's own readers).
 * What the checks read is dropped when malformed, so an old file, or one with a damaged section, loads with that section empty; the
 * set is read as strictly as the app reads it, so a view or sheet the app would refuse the file for refuses it here too.
 * A file that is not a project file, or that a newer build wrote, is refused with the app's wording.
 */

import { readJoineryList } from './joinery-spec-read.js';
import { DEFAULT_JOINERY_MAPPING, readJoineryMapping, type JoineryMapping } from './joinery-mapping.js';
import { PROJECT_FILE_FORMAT, PROJECT_FILE_VERSION, declaredVersion } from './project-version.js';
import { readSchedule, scheduleFilterProperties, type ProjectSchedule } from './sub-reports.js';
import type { JoinerySpec } from '@ifc-lite/create';
import { readJoineryOverrides, type JoineryCellOverride } from './joinery-overrides.js';
import { scheduleModelsOf } from './schedule-models.js';
import { joineryScheduleData, type JoineryProject, type ScheduleModel } from './joinery-schedule.js';
import { subReportChecksOf, type SubReportCheck } from './sub-report-check.js';
import { readBoqArticles, boqPropertyNames, type BoqArticle } from './boq.js';
import { boqMissing, computeBoq } from './boq-compute.js';
import { readBoqElements, storeSource } from './boq-read.js';
import { readinessOfModel } from './readiness-read.js';
import { structuralReadiness, type FarElementFact, type ReadinessFinding } from './readiness.js';
import { storeWallBearing } from './discipline-store-facts.js';
import { hasStructuralPlan } from './wall-bearing.js';
import { readClassificationMappings, type ClassificationMapping } from './classification.js';
import { readUnitsAndNumbers, type UnitsAndNumbers } from './units-and-numbers.js';
import type { MeshData } from '@ifc-lite/geometry';
import { knownGraphicStandard, graphicStandardOf, type GraphicStandard } from './graphic-standard.js';
import { readTitleBlockTemplate } from './title-block-template-read.js';
import { readProjectLanguage, type NameLanguage } from './names.js';
import type { TitleBlockTemplate } from './title-block-template.js';
import { readTitleBlock, readTitleBlockParams } from './title-block-file-read.js';
import { readTitleSources, type TitleSources } from './title-block-sources.js';
import type { TitleBlockParam } from './title-block-params.js';
import { readSheetStatus } from './sheet-status.js';
import { projectTitleBlockMisfits, readProjectSheets, type ProjectSheets } from './project-title-block-fit.js';
import { PAC_MODES, type PacMode } from './pac-set.js';
import { readUrbanSettings } from './urban-settings-read.js';
import type { UrbanSettings } from './urban-indicators.js';
import { readSiteArea } from './site-area.js';
import type { StoreyInput } from './view-defaults.js';
import { readMaterials, type ProjectMaterial } from './materials.js';
import { readUnderlays } from './underlay-read.js';
import { readDxfUnderlays } from './dxf-underlay-read.js';
import type { ViewUnderlay } from './underlay.js';
import type { ViewDxfUnderlay } from './dxf-underlay.js';
import { ruralScopeOfModel, type RuralScopeModel } from './rural-scope-read.js';
import { readProjectSet, type ProjectSet } from './project-set.js';

/** What the checks read of a project file. */
export interface ProjectFacts extends JoineryProject, Partial<ProjectSheets> {
  /** The project's name; empty when the file has none. */
  name: string;
  /** The version the file declares. */
  version: number;
  schedules: ProjectSchedule[];
  joineryTypes: JoinerySpec[];
  joineryMapping: JoineryMapping;
  /** The project's setting "include far-away elements in framing" (`framing.ts`); false when the file does not say so. */
  includeFarElements: boolean;
  /** The status every sheet prints beside its title block (`sheet-status.ts`); absent when the file sets none. */
  sheetStatus?: string;
  /** The cells of the joinery schedules typed over the model's (#446), by type and row; absent when the file has none. `scheduleOf` prints them. */
  joineryOverrides?: JoineryCellOverride[];
  /** The project opts in to the ByggesaksBIM (Norway) readiness check (#372); false when the file does not say so. */
  byggesaksbim: boolean;
  /** How many models the project is drawn from (`models` in the file); absent when the file does not say. */
  modelCount?: number;
  /** The bill of quantities' articles (#75); empty when the file has none. */
  boqArticles: BoqArticle[];
  /** The site area in m² typed in the app (`siteArea`); absent: the plot drawn on the site plan, else the model's IfcSite. */
  siteArea?: number;
  /** The office's classification mappings (#89); empty when the file has none. */
  classificationMappings: ClassificationMapping[];
  /** The project's "Units and numbers" setting (#88), as the app reads it; absent when the file sets none. Hand it to `sheetFormat` for every figure the command line or an export writes. */
  unitsAndNumbers?: UnitsAndNumbers;
  /** The graphic standard the project names (#365), a built-in one other than the default; absent when the file names none or the default. A build draws with its pens. */
  graphicStandard?: GraphicStandard;
  /** The id of a graphic standard the file names that this build does not have (a file from a newer app); the build falls back to the default and says so. */
  unknownGraphicStandard?: string;
  /** The title block layout the project keeps (the Romanian one, or any the app edited); absent: the standard layout. A build prints it on every sheet. */
  titleBlockTemplate?: TitleBlockTemplate;
  /** The language the project's generated names were made in (`language` in the file, `ro` or `en`); absent when the file records none or one that is not accepted. A build names a new set in it. */
  language?: NameLanguage;
  /** A `language` the file records that is not `ro` or `en` (`readProjectLanguage`); ignored, and the build says so. */
  unknownLanguage?: string;
  /** The title block values typed in the app (project number, designer, the F_01 fields, ...), by field id; absent when the file has none. A typed value beats the model's (`title-block-sources.ts`). */
  titleBlock?: Record<string, string>;
  /** The office's mapping of title block fields to model sources; absent: the defaults. */
  titleBlockSources?: TitleSources;
  /** The project's own title block parameters (`{Name}` in a layout); absent when the file has none. */
  titleBlockParams?: TitleBlockParam[];
  /** The permit project the project makes (`PacMode`); absent: the full one. Only `rural` changes what is checked and built. */
  pacMode?: PacMode;
  /** The urban indicators' terrain level, ±0.00 and storeys left out of Ad for CUT; absent: the defaults. */
  urbanSettings?: UrbanSettings;
  /** The project's own drawing set (#479): what `ifcsheet build --project` prints; its lists are empty when the file holds none. */
  set: ProjectSet;
  /** The pictures laid under views (#457); absent when the file has none. A build prints each on the sheets it names, when the generated set has that view and sheet. */
  underlays?: ViewUnderlay[];
  /** The DXF drawings laid under plan views (#547); absent when the file has none. */
  dxfUnderlays?: ViewDxfUnderlay[];
  /** The project's building materials table (#90); absent when the file has none. A build paints elevations and sections by its fills (#633). */
  materials?: ProjectMaterial[];
}

type Json = Record<string, unknown>;
const isStorey = (s: unknown): s is StoreyInput => isObject(s) && typeof s.name === 'string' && typeof s.elevation === 'number';
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The flips a project keeps per element GlobalId (1 to 3), the entries that are not one dropped. */
export function readSymbolFlips(value: Record<string, unknown>): Record<string, number> {
  return Object.fromEntries(Object.entries(value).filter((e): e is [string, number] => typeof e[1] === 'number' && Number.isInteger(e[1]) && e[1] >= 1 && e[1] <= 3));
}

/** A project file's text, read. Throws an Error with the app's wording when it is not a project file or is newer than this build reads. */
export function readProjectFile(text: string): ProjectFacts {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    throw new Error(`Not a project file: invalid JSON (${err instanceof Error ? err.message : String(err)})`);
  }
  if (!isObject(parsed) || parsed.format !== PROJECT_FILE_FORMAT) throw new Error(`Not a project file: /format must be "${PROJECT_FILE_FORMAT}"`);
  const version = declaredVersion(parsed);
  if (version === null) throw new Error('Not a project file: /version must be a whole number from 1');
  if (version > PROJECT_FILE_VERSION) throw new Error(`Project file version ${version} is newer than this build reads (${PROJECT_FILE_VERSION})`);
  const standard = knownGraphicStandard(parsed.graphicStandard);
  const titleBlockTemplate = readTitleBlockTemplate(parsed.titleBlockTemplate);
  const language = readProjectLanguage(parsed.language);
  const titleBlock = readTitleBlock(parsed.titleBlock);
  const titleBlockSources = readTitleSources(parsed.titleBlockSources);
  const titleBlockParams = readTitleBlockParams(parsed.titleBlockParams);
  const urbanSettings = readUrbanSettings(parsed.urbanSettings);
  // Before the lenient fields: a view, sheet or draft the app refuses the file for refuses it here first, as in the app.
  const set = readProjectSet(parsed);
  const underlays = readUnderlays(parsed);
  const dxfUnderlays = readDxfUnderlays(parsed);
  const materials = readMaterials(parsed.materials);
  const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
  const sheets = readProjectSheets(parsed);
  return {
    name: typeof parsed.name === 'string' ? parsed.name.trim() : '',
    version,
    schedules: list(parsed.schedules).flatMap((s) => readSchedule(s) ?? []),
    joineryTypes: readJoineryList(parsed.joineryTypes),
    joineryMapping: parsed.joineryMapping !== undefined ? readJoineryMapping(parsed.joineryMapping) : { ...DEFAULT_JOINERY_MAPPING },
    includeFarElements: parsed.includeFarElements === true,
    ...(readSheetStatus(parsed.sheetStatus) ? { sheetStatus: readSheetStatus(parsed.sheetStatus) } : {}),
    ...(readJoineryOverrides(parsed.joineryOverrides) ? { joineryOverrides: readJoineryOverrides(parsed.joineryOverrides) } : {}),
    byggesaksbim: parsed.byggesaksbim === true,
    ...(Array.isArray(parsed.models) ? { modelCount: parsed.models.length } : {}),
    boqArticles: readBoqArticles(parsed.boqArticles),
    ...(readSiteArea(parsed.siteArea) !== undefined ? { siteArea: readSiteArea(parsed.siteArea) } : {}),
    classificationMappings: readClassificationMappings(parsed.classificationMappings),
    ...(readUnitsAndNumbers(parsed.unitsAndNumbers) ? { unitsAndNumbers: readUnitsAndNumbers(parsed.unitsAndNumbers) } : {}),
    ...(standard.id !== undefined ? { graphicStandard: graphicStandardOf(standard.id) } : {}),
    ...(standard.unknown !== undefined ? { unknownGraphicStandard: standard.unknown } : {}),
    ...(titleBlockTemplate ? { titleBlockTemplate } : {}),
    ...(language.language !== undefined ? { language: language.language } : {}),
    ...(language.unknown !== undefined ? { unknownLanguage: language.unknown } : {}),
    ...(titleBlock ? { titleBlock } : {}),
    ...(titleBlockSources ? { titleBlockSources } : {}),
    ...(titleBlockParams?.length ? { titleBlockParams } : {}),
    // The saved sheets, as far as a title block reads them: what `ready.titleBlockFit` is judged on.
    ...(sheets.sheets.length > 0 ? sheets : {}),
    ...(PAC_MODES.find((m) => m === parsed.pacMode) ? { pacMode: PAC_MODES.find((m) => m === parsed.pacMode) } : {}),
    ...(urbanSettings ? { urbanSettings } : {}),
    set,
    ...(underlays.length > 0 ? { underlays } : {}),
    ...(dxfUnderlays.length > 0 ? { dxfUnderlays } : {}),
    ...(materials.length > 0 ? { materials } : {}),
    ...(parsed.openingLines === 'hinge' || parsed.openingLines === 'handle' ? { openingLines: parsed.openingLines } : {}),
    ...(isObject(parsed.symbolFlips) ? { symbolFlips: readSymbolFlips(parsed.symbolFlips) } : {}),
  };
}

/**
 * The sub-report checks of a project over the models: each split schedule's rows (the catalogue and mapping of the
 * project applied, `joineryScheduleData`) against its parts. What `readinessOfModel` takes as its second argument.
 */
export function projectSubReportChecks(project: ProjectFacts, models: readonly ScheduleModel[]): SubReportCheck[] {
  return subReportChecksOf(project.schedules, (kind) => joineryScheduleData(models, project, kind, undefined, scheduleFilterProperties(project.schedules)));
}

/**
 * The readiness findings of an opened model with a project: the model's own, then a pair for each split schedule
 * whose parts overlap or leave elements out. Without a project, `readinessOfModel` alone.
 */
export function readinessWithProject(model: Omit<RuralScopeModel, 'storeys'> & { storeys: readonly unknown[]; extent?: unknown; geometryRead?: boolean; farElements?: readonly FarElementFact[]; meshes?: readonly MeshData[] }, project: ProjectFacts | undefined, modelId = 'model'): ReadinessFinding[] {
  const checks = project ? projectSubReportChecks(project, scheduleModelsOf(model, '', modelId)) : [];
  // What the project's articles take and the model does not state (#75); nothing when the project has no articles.
  const articles = project?.boqArticles ?? [];
  const boq = articles.length > 0 ? boqMissing(computeBoq(readBoqElements(storeSource(modelId, model.dataStore), new Set(boqPropertyNames(articles))), articles)) : undefined;
  // The title block values the project's layout cuts short on its saved sheets: the `fitCell` the sheets print with, judged on the same lookup (`project-title-block-fit.ts`).
  const misfits = project ? projectTitleBlockMisfits(project, model.dataStore) : [];
  // Against the simplified PAC's scope, for a project in that mode only (measuring the footprints reads the geometry).
  const rural = project?.pacMode === 'rural' ? ruralScopeOfModel({ ...model, storeys: model.storeys.filter(isStorey) }, project.urbanSettings) : undefined;
  // What the walls say of LoadBearing, for a project with a structural plan: it decides which of them the plan draws.
  const structural = hasStructuralPlan(project?.views) ? structuralReadiness(storeWallBearing([model.dataStore])) : [];
  return [...readinessOfModel(model, checks, boq, misfits, rural), ...structural];
}
