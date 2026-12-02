/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The office part of a set template (#987): the project's library, its drawing settings and the drafting session's
 * current ones, so one `.bvset` file carries a whole office setup. It sits under `carried`, which the file reader keeps
 * unread: a build from before it ignores `library`, `settings` and `drafting` and still applies the sheet rules, and an
 * old file has none of them and reads as it did. The library is a `.bvlib` payload, written and read by the library
 * file's own code (`catalogue/`), not a third format. Nothing of the project itself is in it: no model, sheet or draft.
 */

import type { SetTemplate } from '@bimvoice/ifcsheet';
import { CATALOGUE_FILE_FORMAT, CATALOGUE_FILE_VERSION, CATALOGUE_KINDS, parseCatalogue, selectKinds, type Catalogue } from '@/catalogue/catalogue-file';
import { applyCatalogueImport, projectCatalogue } from '@/catalogue/catalogue-store';
import { resolve } from '@/i18n/registry';
import type { TranslationKey } from '@/i18n';
import type { Reason } from '@/project/drawing-set';
import { DOCUMENT_FIELDS } from '@/project/fields';
import { EMPTY_PROJECT, useProjectStore, type ProjectState } from '@/project/project-store';
import type { ProjectDocument } from '@/project/types';
import { applyDrafting, captureDrafting, readDrafting } from './drafting-defaults';

/** The project fields that are an office's way of drawing and no kind of the library; each is read by its own reader. The graphic standard (pens) goes in the library, which has a place for it. */
export const OFFICE_FIELDS = ['openingLines', 'unitsAndNumbers', 'lineTypes', 'hatchDefaults', 'titleBlockSources', 'annotationPresets', 'seriesTemplates'] as const satisfies readonly (keyof ProjectDocument)[];
export type OfficeField = (typeof OFFICE_FIELDS)[number];

const isEmpty = (v: unknown): boolean => v === undefined || v === null || (typeof v === 'object' && Object.keys(v).length === 0);

/** The tag fields are carried on their own, as before (`capture.ts`), so an older build takes them too. */
const KINDS = new Set(CATALOGUE_KINDS.filter((k) => k !== 'tagFields'));

/** The office part of the open project, as entries of `SetTemplate.carried`. */
export function captureOffice(name: string, s: ProjectState): Record<string, unknown> {
  const settings = Object.fromEntries(OFFICE_FIELDS.flatMap((key) => (isEmpty(s[key]) ? [] : [[key, s[key]]])));
  return {
    library: { format: CATALOGUE_FILE_FORMAT, version: CATALOGUE_FILE_VERSION, name, ...selectKinds(projectCatalogue(s), KINDS), ...(s.graphicStandard ? { graphicStandard: s.graphicStandard } : {}) },
    ...(Object.keys(settings).length > 0 ? { settings } : {}),
    drafting: captureDrafting(),
  };
}

/** What a person makes in a project, or a saved one holds: while each of these is the very value a new project has, nobody has worked on it. */
const WORK: readonly (keyof ProjectDocument)[] = ['sheets', 'drafts', 'draftLayers', 'textStyles', 'dimStyles', 'annotationTypes', 'symbols', 'legends', 'schedules', 'details', 'hatchPatterns', 'titleBlock', 'titleBlockParams', 'titleBlockTemplate'];

/** Whether the project is a new one: not restored, not opened from a file, not drawn in. By identity, as the starting set is told (`starting-set.ts`). */
export const isNewProject = (s: ProjectState = useProjectStore.getState()): boolean => WORK.every((key) => s[key] === EMPTY_PROJECT[key]);

/** The library a template carries; null when it carries none. Throws when it cannot be read. */
function libraryOf(template: SetTemplate): Catalogue | null {
  const raw = template.carried?.library;
  return raw === undefined ? null : parseCatalogue(JSON.stringify(raw)).catalogue;
}

const unreadable = (what: TranslationKey): Reason => ({ key: 'setTemplate.note.carried', params: { what: resolve(what) } });

/** Each carried setting as its own field reads it; what it cannot read is left out and said. */
function readSettings(raw: unknown, notes: Reason[]): Partial<Pick<ProjectDocument, OfficeField>> {
  const out: Record<string, unknown> = {};
  for (const key of OFFICE_FIELDS) {
    const value = (raw as Record<string, unknown> | null | undefined)?.[key];
    if (value === undefined) continue;
    try {
      const read = DOCUMENT_FIELDS.find((f) => f.key === key)?.read({ [key]: value }) as Record<string, unknown> | undefined;
      if (isEmpty(read?.[key])) notes.push(unreadable(`officeTemplate.field.${key}`));
      else out[key] = read?.[key];
    } catch (error) {
      console.warn(`[ifcsheet] the template's ${key} could not be read`, error);
      notes.push(unreadable(`officeTemplate.field.${key}`));
    }
  }
  return out as Partial<Pick<ProjectDocument, OfficeField>>;
}

export interface OfficeApplied {
  /** What could not be read. */
  notes: Reason[];
  /** What arrived, for the page the set arrives on. */
  arrived: Reason[];
}

/**
 * Apply the office part. In a new project the template's definition wins a clash of names (it is the office's own Standard
 * text style, not the app's); in a project someone worked on, the project's stays and only unset settings are filled.
 */
export function applyOffice(template: SetTemplate, isNew: boolean): OfficeApplied {
  const notes: Reason[] = [];
  const arrived: Reason[] = [];
  const { carried } = template;
  if (!carried) return { notes, arrived };
  try {
    const library = libraryOf(template);
    if (library) {
      const report = applyCatalogueImport(library, isNew ? 'theirs' : 'mine');
      const parts = CATALOGUE_KINDS.flatMap((k) => { const n = report[k].added + report[k].replaced; return n > 0 ? [`${resolve(`library.kind.${k}` as TranslationKey)} ${n}`] : []; });
      if (parts.length > 0) arrived.push({ key: 'officeTemplate.arrived.library', params: { what: parts.join(', ') } });
    }
  } catch (error) {
    console.warn('[ifcsheet] the template\'s library could not be read', error);
    notes.push(unreadable('officeTemplate.what.library'));
  }
  const settings = readSettings(carried.settings, notes);
  const now = useProjectStore.getState();
  const taken = OFFICE_FIELDS.filter((key) => settings[key] !== undefined && (isNew || isEmpty(now[key])));
  if (taken.length > 0) {
    useProjectStore.setState({ ...Object.fromEntries(taken.map((key) => [key, settings[key]])), dirty: true });
    arrived.push({ key: 'officeTemplate.arrived.settings', params: { what: taken.map((key) => resolve(`officeTemplate.field.${key}`)).join(', ') } });
  }
  if (carried.drafting !== undefined) {
    const drafting = readDrafting(carried.drafting);
    if (drafting) {
      applyDrafting(drafting);
      arrived.push({ key: 'officeTemplate.arrived.drafting', params: { pattern: drafting.hatchPattern ?? '-', scale: drafting.hatchScale ?? '-', angle: drafting.hatchAngle ?? '-', text: drafting.textStyle ?? '-', dim: drafting.dimStyle ?? '-', layer: drafting.layer ?? '-' } });
    } else notes.push(unreadable('officeTemplate.what.drafting'));
  }
  return { notes, arrived };
}
