/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The drawing set a model starts with, made without a browser: the views the
 * app gives a new project (a plan per level, the four elevations, a 3D view),
 * completed the way the Wall completes them when the model opens (each
 * elevation's plane and depth, each plan's scale, the two proposed sections,
 * a foundation plan when the building has footings or piles), then hung on
 * numbered sheets.
 *
 * It follows the Wall's start step by step (`ensureDrawingSet` in
 * `apps/viewer/src/project/drawing-set-actions.ts`) for a project that has no
 * views yet, over the same pure layout (`drawing-set.ts`). The viewer test
 * `project/engine-default-set.fzk.test.ts` runs both on one model and holds
 * them equal.
 */

import { hasDrawableGeometry } from './drawable.js';
import { buildDrawingSet, groundPlan, groupsThatDoNotFit, type ModelExtent, type SetGroup } from './drawing-set.js';
import type { ElevationProjectView, NumberingScheme, PlanProjectView, ProjectDocument, ProjectLevel, ProjectView, SectionProjectView, SheetTemplate, TemplateSeries } from './document.js';
import { startingFoundationPlan } from './discipline-plans.js';
import { foundationReach } from './foundation-plan.js';
import { freshProjectId } from './ids.js';
import { nameLanguageOf, nameOf, withNameLanguage } from './names.js';
import { DEFAULT_SCHEME } from './numbering.js';
import { proposeSections, type ProposalInput, type SectionProposal } from './section-proposals.js';
import { sectionPlaneThrough } from './section-plane.js';
import { assignDefaultTemplates, defaultViewTemplates } from './view-templates.js';
import type { SetTemplate } from './set-template.js';
import { applySetTemplate } from './set-template-apply.js';
import type { TemplateNote, TemplateNoteKey } from './set-template-notes.js';
import { elevationDepth, proposalDepth } from './set-defaults.js';
import { elevationDefaults } from './square-elevation.js';
import { ELEVATION_DIRECTIONS, defaultPlanCutHeight, defaultViews, elevationName, levelFloorY, levelsFromStoreys, resolvePlanLevel, sameElevation, uniqueViewName, type StoreyInput } from './view-defaults.js';

/** How many proposed sections the starting set draws (`SET_SECTIONS` in the app). */
export const SET_SECTIONS = 2;

/** What the set is made from: an opened model, or the same facts from elsewhere. */
export interface SetModel {
  /** The project's name in the model, the document's name when none is given. */
  projectName?: string;
  storeys: readonly StoreyInput[];
  extent: ModelExtent | null;
  /** The extent was framed on everything, far-away small elements included; the document records the setting. */
  includeFarElements?: boolean;
  /** How far down the building's foundations take the lowest plans, in the levels' frame (`foundationBottomOf`: the footings' underside, a pile's head), metres; absent when it has none. */
  foundationBottom?: number;
  /** The building has footings or piles (`hasFootingsOrPiles`, over the meshes the extent is framed on): a new set draws a foundation plan. Absent: it has none. */
  footingsOrPiles?: boolean;
  proposalInput(level: ProjectLevel): ProposalInput | null;
}

export interface DefaultSetOptions {
  /** The project's name; else the model's (`SetModel.projectName`), else the untitled name in the installed language. */
  name?: string;
  /** Creation time stamped on views and sheets, ms (default: now). */
  now?: number;
  /** The template each series starts its sheets from. */
  templates?: Partial<Record<TemplateSeries, SheetTemplate>>;
  /** The project's numbering (default: A-101 style). */
  scheme?: NumberingScheme;
  /** A set template (#21): the sheets are made by its rules (`applySetTemplate`) instead of the automatic grouping; the views are the same. */
  setTemplate?: SetTemplate;
  /**
   * The language the set's names are made in (`ro`, `en`; `names.ts`), recorded on the document as `language`. Absent:
   * the installed resolver names it (the app's catalogue; English without one) and no language is recorded. A tag the
   * engine has no names in names the set in English.
   */
  language?: string;
  /** The language the notes printed on the sheets are written in (`applySetTemplate`); default English. */
  locale?: string;
}

/** Something the person should know about the set, as a catalogue key and its parameters. */
export interface SetNote {
  key: 'draftSet.note.noStoreys' | 'draftSet.note.noFit' | TemplateNoteKey;
  params: Record<string, string | number>;
}

export interface DefaultSet {
  /** The project document: the views, the sheets they hang on, today's date in the title block. */
  document: ProjectDocument;
  /** The levels the plans are cut on. */
  levels: ProjectLevel[];
  notes: SetNote[];
  /** The layout chose the papers of the sheets (`choosePaper`); absent when a set template did, and for a project's own set. */
  paperChosen?: true;
}

/** The first mark (A, B, … Z, AA …) no section in `views` is named with. */
function nextSectionMark(views: readonly ProjectView[]): string {
  const taken = new Set(views.filter((v) => v.kind === 'section').map((v) => v.name.toLowerCase()));
  for (let i = 0; ; i++) {
    let mark = '';
    for (let n = i; n >= 0; n = Math.floor(n / 26) - 1) mark = String.fromCharCode(65 + (n % 26)) + mark;
    if (!taken.has(nameOf('names.view.section', { mark }).toLowerCase())) return mark;
  }
}

class Planner {
  readonly views: ProjectView[];
  readonly notes: SetNote[] = [];

  constructor(readonly levels: ProjectLevel[], readonly extent: ModelExtent, readonly now: number) {
    this.views = defaultViews(levels, now);
  }

  /** A view as the store adds one (`addProjectView`): a fresh id, a name no other view has, stamped now. */
  private add<V extends ProjectView>(view: Omit<V, 'id' | 'createdAt'>): V {
    const made = { ...view, id: freshProjectId('view'), name: uniqueViewName(view.name, this.views), createdAt: this.now } as V;
    this.views.push(made);
    return made;
  }

  private patch(id: string, patch: Partial<ProjectView>): void {
    const i = this.views.findIndex((v) => v.id === id);
    if (i >= 0) this.views[i] = { ...this.views[i], ...patch } as ProjectView;
  }

  /** One plan per level that has none; a model with no storeys gets one cut at mid-height. A new plan is drawn square to the building (`plan-orientation.ts`). */
  plans(): void {
    const levels: ProjectLevel[] = [];
    for (const level of [...this.levels].sort((a, b) => a.elevation - b.elevation)) {
      if (!levels.some((l) => sameElevation(l.elevation, level.elevation))) levels.push(level);
    }
    if (levels.length === 0) {
      if (this.views.some((v) => v.kind === 'plan')) return;
      const height = Math.round(((this.extent.max.y - this.extent.min.y) / 2) * 10) / 10;
      this.notes.push({ key: 'draftSet.note.noStoreys', params: { height } });
      this.add<PlanProjectView>({ kind: 'plan', name: nameOf('names.view.plan'), cutHeight: height, level: { name: nameOf('names.view.plan'), elevation: this.extent.min.y, storeyGlobalIds: [] }, orientation: 'building' });
      return;
    }
    for (const level of levels) {
      if (this.views.some((v) => v.kind === 'plan' && sameElevation(v.level.elevation, level.elevation))) continue;
      this.add<PlanProjectView>({ kind: 'plan', name: level.name, cutHeight: defaultPlanCutHeight(level, this.levels), level: { name: level.name, elevation: level.elevation, storeyGlobalIds: [...level.storeyGlobalIds] }, orientation: 'building' });
    }
  }

  /** The plans of the lowest level see down to the footings below its floor (`foundationReach`, #1031); a plan with a depth of its own keeps it. */
  foundations(bottom: number | undefined): void {
    for (const reach of foundationReach(this.views, this.levels, bottom)) this.patch(reach.viewId, { viewDepth: reach.viewDepth });
  }

  /** The foundation plan, on the lowest level, of a building with footings or piles (`startingFoundationPlan`). */
  foundationPlan(footingsOrPiles: boolean): void {
    const plan = startingFoundationPlan(footingsOrPiles, this.views, this.levels);
    if (plan) this.views.push({ ...plan, createdAt: this.now });
  }

  /**
   * The site plan a template with a `site` rule draws: the ground storey's cut, flagged `site`, at the scale the rule
   * asks for. None when the project has one already (the app's `ensureSitePlan` keeps the first too) or has no plan.
   */
  sitePlan(template: SetTemplate | undefined): void {
    const slots = template?.sheets.flatMap((s) => s.slots).flatMap((s) => (s.view.kind === 'site' ? [{ nth: s.view.nth ?? 0, scale: s.scale }] : [])) ?? [];
    const ground = groundPlan(this.views.filter((v) => !v.detail));
    if (slots.length === 0 || !ground) return;
    // A rule for a further site plan (`nth`) is met by a further site plan of its own: one already there is kept, never read twice.
    const have = this.views.filter((v) => v.kind === 'plan' && v.site && !v.detail).length;
    for (let nth = have; nth <= Math.max(...slots.map((s) => s.nth)); nth++) {
      const slot = slots.find((s) => s.nth === nth);
      this.add<PlanProjectView>({ kind: 'plan', name: nth === 0 ? nameOf('names.view.site') : `${nameOf('names.view.site')} ${nth + 1}`, cutHeight: ground.cutHeight, level: ground.level, site: true, ...(slot?.scale === undefined ? {} : { scale: slot.scale }) });
    }
  }

  /** The four elevations, each plane outside its facade and each seeing through the building; square to a building that is turned (`elevationDefaults`). */
  elevations(): void {
    for (const direction of ELEVATION_DIRECTIONS) {
      const found = this.views.find((v): v is ElevationProjectView => v.kind === 'elevation' && v.direction === direction && !v.interior);
      if (!found) {
        this.add<ElevationProjectView>({ kind: 'elevation', name: elevationName(direction), direction, ...elevationDefaults(direction, this.extent) });
        continue;
      }
      // One with a plane of its own keeps it; one with none is placed as a new one is, square to a turned building.
      if (found.plane) continue;
      const placed = found.planeOffset === undefined ? elevationDefaults(direction, this.extent) : null;
      if (found.viewDepth == null) this.patch(found.id, { viewDepth: placed?.viewDepth ?? elevationDepth(direction, this.extent) });
      if (placed) this.patch(found.id, placed.plane ? { plane: placed.plane } : { planeOffset: placed.planeOffset });
    }
  }

  /** A plan with no scale of its own takes the one the set will draw it at. */
  planScales(templates: Partial<Record<TemplateSeries, SheetTemplate>>, setTemplate?: SetTemplate): void {
    const plans = this.views.filter((v): v is PlanProjectView => v.kind === 'plan' && !v.detail);
    const planned = setTemplate ? applySetTemplate(setTemplate, { views: plans, extent: this.extent }).sheets : buildDrawingSet({ views: plans, extent: this.extent, templates });
    const scales = new Map(planned.flatMap((s) => (s.viewports ?? []).map((vp) => [vp.viewId, vp.scale] as const)));
    for (const plan of plans) {
      const scale = scales.get(plan.id);
      if (scale !== undefined && plan.scale === undefined) this.patch(plan.id, { scale });
    }
  }

  /** The section the SECTION command would make along a proposal's line on `plan`. */
  private proposedSection(plan: PlanProjectView, proposal: SectionProposal): SectionProjectView | null {
    const y = levelFloorY(resolvePlanLevel(plan, this.levels) ?? plan.level) + plan.cutHeight;
    const custom = sectionPlaneThrough({ x: proposal.a.x, y, z: proposal.a.z }, { x: proposal.b.x, y, z: proposal.b.z }, { x: proposal.side.x, y, z: proposal.side.z });
    if (!custom) return null;
    const name = nameOf('names.view.section', { mark: nextSectionMark(this.views) });
    return this.add<SectionProjectView>({ kind: 'section', name, plane: { axis: 'front', offset: custom.distance, flipped: false, custom }, through: proposal.label });
  }

  /** The proposed sections the set draws, on the ground plan (`groundPlan`), each seeing to the far side of the building. */
  sections(model: SetModel): void {
    if (this.views.some((v) => v.kind === 'section')) return;
    const plan = groundPlan(this.views);
    const input = plan ? model.proposalInput(plan.level) : null;
    if (!plan || !input) return;
    for (const proposal of proposeSections(input).slice(0, SET_SECTIONS)) {
      const existing = this.views.find((v): v is SectionProjectView => v.kind === 'section' && v.through === proposal.label);
      const section = existing ?? this.proposedSection(plan, proposal);
      if (section && section.viewDepth == null) this.patch(section.id, { viewDepth: proposalDepth(proposal, this.extent) });
    }
  }
}

/**
 * The starting drawing set for `model`: what the Wall lays out when the model
 * opens on an empty project. `null` when the model has no extent (no
 * geometry): there is nothing to measure the sheets on.
 */
export function generateDefaultSet(model: SetModel, options: DefaultSetOptions = {}): DefaultSet | null {
  const set = withNameLanguage(options.language, () => generateSet(model, options));
  return set && options.language !== undefined ? { ...set, document: { ...set.document, language: nameLanguageOf(options.language) ?? 'en' } } : set;
}

function generateSet(model: SetModel, options: DefaultSetOptions): DefaultSet | null {
  if (!hasDrawableGeometry(model) || !model.extent) return null;
  const now = options.now ?? Date.now();
  const templates = options.templates ?? {};
  const levels = levelsFromStoreys(model.storeys);
  const planner = new Planner(levels, model.extent, now);
  planner.plans();
  planner.foundations(model.foundationBottom);
  // A set template says itself which drawings the set holds: a foundation plan it does not ask for would hang on no sheet.
  if (!options.setTemplate) planner.foundationPlan(model.footingsOrPiles === true);
  planner.elevations();
  planner.sitePlan(options.setTemplate);
  planner.planScales(templates, options.setTemplate);
  planner.sections(model);
  const chosen = options.setTemplate?.numbering ?? options.scheme;
  const scheme = chosen ?? DEFAULT_SCHEME;
  const ruled = options.setTemplate ? applySetTemplate(options.setTemplate, { views: planner.views, extent: model.extent, now, scheme, ...(options.locale ? { locale: options.locale } : {}) }) : null;
  const sheets = ruled ? ruled.sheets : buildDrawingSet({ views: planner.views, extent: model.extent, now, templates, scheme });
  // The schedules a template carries are added by the app; the engine says so rather than leave them out silently.
  const schedules = (options.setTemplate?.schedules ?? []).map((r): TemplateNote => ({ key: 'setTemplate.note.schedule', params: { kind: r.kind, name: r.name } }));
  const notes = [...planner.notes, ...(ruled?.notes ?? []), ...schedules, ...groupsThatDoNotFit(planner.views, model.extent).map((kind: SetGroup): SetNote => ({ key: 'draftSet.note.noFit', params: { kind } }))];
  // The starting view templates (#44): one per kind, named on the views the set drew.
  const viewTemplates = defaultViewTemplates((kind) => nameOf(`names.viewTemplate.${kind}`), () => freshProjectId('viewtemplate'));
  return {
    document: {
      name: options.name ?? (model.projectName || nameOf('names.project.untitled')),
      models: [],
      views: assignDefaultTemplates(planner.views, viewTemplates),
      viewTemplates,
      sheets,
      titleBlock: { date: new Date(now).toISOString().slice(0, 10) },
      ...(chosen ? { sheetNumbering: chosen } : {}),
      ...(model.includeFarElements ? { includeFarElements: true } : {}),
    },
    levels,
    notes,
    ...(ruled ? {} : { paperChosen: true as const }),
  };
}
