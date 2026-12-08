/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The drawing standard a `ifcsheet build` draws with (#365): a project's own (`graphicStandard`, `titleBlockTemplate`) or
 * one named with `--standard <id>` (`ro`: the Romanian pack, the same definition the app's "Install standard" applies).
 * A standard names its pens and the title block layout; without either, the build prints what it always printed.
 */

import type { NumberingScheme } from './document.js';
import { conventionOfDirection, graphicStandardOf, type GraphicStandard } from './graphic-standard.js';
import type { DefaultSet } from './default-set.js';
import type { ProjectFacts } from './project-read.js';
import type { ProjectMaterial } from './materials.js';
import { COMMAND_LINE_STANDARD_IDS, packForCommandLine } from './standard-pack.js';
import { DEFAULT_TITLE_BLOCK_METRICS } from './title-block-standard.js';
import { iso7200CaptionsFor, iso7200TitleBlock } from './title-block-iso7200.js';
import { withPackMaterials } from './standard-pack-materials.js';
import type { PenTable } from './view-style.js';

/** What the build takes of the chosen standard. */
export interface BuildStandard {
  /** The pens for the drawings; absent: the engine's own table, byte for byte what the build drew before standards. */
  pens?: PenTable;
  /** The layout of every sheet's title block; absent: the standard layout. */
  titleBlockTemplate?: ProjectFacts['titleBlockTemplate'];
  /** The title block values typed in the project, the model-source mapping and the project's parameters: what the app prints on every sheet over the model's values. Not set by a pack. */
  titleBlock?: ProjectFacts['titleBlock'];
  titleBlockSources?: ProjectFacts['titleBlockSources'];
  titleBlockParams?: ProjectFacts['titleBlockParams'];
  /** The project's "Units and numbers" with the pack's fields over it (the app's install changes only the fields the pack sets); absent: neither sets any. The figures the build prints are written with it. */
  unitsAndNumbers?: ProjectFacts['unitsAndNumbers'];
  /** The numbering scheme of the sheets: the pack's (`--standard`); absent: the default one. */
  sheetNumbering?: NumberingScheme;
  /** The opening-line convention of the elevations' door and window symbols: the pack's (installing a standard sets it), else the project's; absent: `handle`. */
  openingLines?: 'handle' | 'hinge';
  /** What the build says about the choice (a project from a newer app). */
  notes: string[];
}

/**
 * The ids of `--standard` that choose a title block layout alone, not a drawing standard: the ISO 7200 layout
 * (`title-block-iso7200.ts`) with its captions in the build's language (`iso7200`: Romanian under `--locale ro`, else English)
 * or in German (`iso7200-de`). The pens, units and numbering stay the project's.
 */
export const TITLE_BLOCK_STANDARD_IDS: readonly string[] = ['iso7200', 'iso7200-de'];

/** The wording for an id `--standard` does not know. */
export const unknownStandardMessage = (id: string): string => `ifcsheet: unknown standard "${id}". Known standards: ${[...COMMAND_LINE_STANDARD_IDS, ...TITLE_BLOCK_STANDARD_IDS].join(', ')}\n`;

const pensOf = (g: GraphicStandard): PenTable => ({ pens: g.pens, weights: g.weights, materialHatch: g.materialHatch });

/**
 * The standard of a build: `--standard` when given (it wins over the project for the parts a pack sets: the pens and the
 * title block), else the project's. Null for an id that is not a known one.
 */
export function buildStandard(standardId: string | undefined, project: ProjectFacts | undefined, language?: string): BuildStandard | null {
  const notes: string[] = [];
  if (project?.unknownGraphicStandard !== undefined) notes.push(`ifcsheet: the project names the graphic standard "${project.unknownGraphicStandard}", which this version does not have; the default pens are used.`);
  const layoutOnly = standardId !== undefined && TITLE_BLOCK_STANDARD_IDS.includes(standardId);
  const pack = standardId !== undefined && !layoutOnly ? packForCommandLine(standardId) : undefined;
  if (standardId !== undefined && !pack && !layoutOnly) return null;
  const graphic = pack?.graphicStandard !== undefined ? graphicStandardOf(pack.graphicStandard) : project?.graphicStandard;
  const iso = layoutOnly ? iso7200TitleBlock(iso7200CaptionsFor(standardId === 'iso7200-de' ? 'de' : language), graphic ?? DEFAULT_TITLE_BLOCK_METRICS) : undefined;
  const titleBlockTemplate = iso ?? pack?.titleBlockTemplate ?? project?.titleBlockTemplate;
  const units = pack?.unitsAndNumbers ? { ...project?.unitsAndNumbers, ...pack.unitsAndNumbers } : project?.unitsAndNumbers;
  const openingLines = pack?.graphicStandard !== undefined && graphic ? conventionOfDirection(graphic.openingLines) : project?.openingLines;
  return {
    ...(openingLines ? { openingLines } : {}),
    ...(graphic ? { pens: pensOf(graphic) } : {}), ...(pack?.sheetNumbering ? { sheetNumbering: pack.sheetNumbering } : {}), ...(titleBlockTemplate ? { titleBlockTemplate } : {}), ...(units ? { unitsAndNumbers: units } : {}),
    ...(project?.titleBlock ? { titleBlock: project.titleBlock } : {}), ...(project?.titleBlockSources ? { titleBlockSources: project.titleBlockSources } : {}), ...(project?.titleBlockParams ? { titleBlockParams: project.titleBlockParams } : {}),
    notes,
  };
}

/**
 * The project's material table with the chosen standard's hatch rows over it (what the app's "Install standard" writes);
 * `table` itself when no standard is chosen or it carries none. The build's PDF and DXF draw no hatches (`sheet-graphic.ts`),
 * so this is the table `ifcsheet materials --standard` reports.
 */
export function materialsUnder(standardId: string | undefined, table: readonly ProjectMaterial[]): readonly ProjectMaterial[] {
  const pack = standardId !== undefined ? packForCommandLine(standardId) : undefined;
  return pack?.materials ? withPackMaterials(table, pack.materials) : table;
}

/**
 * `set` with the standard's title block layout and the project's typed values, mapping and parameters on its document.
 * The project's values replace the set's starting ones (its date), as loading the project file in the app does.
 */
export function withTitleBlock(set: DefaultSet, standard: BuildStandard): DefaultSet {
  const document = {
    ...set.document,
    ...(standard.titleBlockTemplate ? { titleBlockTemplate: standard.titleBlockTemplate } : {}),
    ...(standard.titleBlock ? { titleBlock: standard.titleBlock } : {}),
    ...(standard.titleBlockSources ? { titleBlockSources: standard.titleBlockSources } : {}),
    ...(standard.titleBlockParams ? { titleBlockParams: standard.titleBlockParams } : {}),
  };
  return { ...set, document };
}
