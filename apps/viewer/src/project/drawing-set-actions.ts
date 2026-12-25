/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What the Wall does to the project: make the drawing set whole (the starting
 * set when a model opens on an empty project, and the DRAFTSET command),
 * change the scale of a group of sheets, swap the view in a sheet's slot for
 * another proposed section. Each is one store
 * write over `drawing-set.ts`'s pure layout.
 */

import type { MeshData } from '@ifc-lite/geometry';
import { applySetTemplate, elevationDefaults, midHeight, sheetScales, type DrawingsPerSheet, type SetTemplate } from '@bimvoice/ifcsheet';
import { createProposedSection } from '@/drafting/section-create';
import { runAsOneUndoStep, runAsStartingState } from '@/drafting/draft-store';
import type { AxisBounds } from '@/lib/section/section-distance';
import { buildDrawingSet, drawingArea, groundPlan, groupsThatDoNotFit, isSetSheet, placeViewports, SET_PAPER, sheetGroup, viewExtent, withViewHung, type ModelExtent, type Reason, type SetGroup } from './drawing-set';
import { ensureFoundationReach } from './foundation-reach';
import { findTemplate, templateFields } from './sheet-templates';
import { addSchedule } from '@/joinery/schedules';
import { isFittedSchedule, isJoinerySchedule, pagesIn, paperHolding, syncSchedulePages } from './schedule-fit';
import { sheetDrawingArea } from './viewport-resize';
import type { ScheduleData } from '@/joinery/schedule-data';
import { scheduleDataOf } from '@/joinery/schedule-split';
import { proposalInputForLevel } from './model-rooms';
import { nextNumber, numberSheets } from './numbering';
import { addProjectView, EMPTY_PROJECT, numberingScheme, updateProjectView, useProjectStore, withDefaultTemplates } from './project-store';
import { forgetStartingSet, hasNewModel, isUntouched, rememberStartingSet, startingSet } from './starting-set';
import { elevationDepth, proposalDepth } from './set-defaults';
import { seedProjectTitleBlock } from './sheets';
import { ensureViewTemplates } from './view-template-start';
import { getLocale, resolve, resolveName } from '@/i18n/registry';
import { nameLanguageOf } from '@bimvoice/ifcsheet/names';
import { ELEVATION_DIRECTIONS, defaultPlanCutHeight, defaultViews, elevationName, freshProjectId, levelsWithoutPlan } from './view-defaults';
import { proposeSections, type SectionProposal } from './section-proposals';
import type { PlanProjectView, ProjectSchedule, ProjectSheet, SectionProjectView, SheetTemplate, TemplateSeries } from './types';

// The ground plan lives with the set's pure layout (`drawing-set.ts`), so the drafting marks can read it without this module's store.
export { groundPlan } from './drawing-set';

/** How many proposed sections the starting set draws; the rest wait in the tray. */
export const SET_SECTIONS = 2;

/**
 * Title block fields typed for the project when a set is laid out: today's date.
 * The project's name, address and organisation are not copied in; every sheet
 * reads them from the model (`title-block-model.ts`) until someone types over them.
 */
export function modelTitleBlock(now = new Date()): Record<string, string> {
  return { date: now.toISOString().slice(0, 10) };
}

/**
 * The new set's sheets renumbered around the sheets already there (a room's
 * interior elevations, made first), so a continuous scheme does not give a
 * set sheet a number one of them already has.
 */
function withoutClashes(existing: readonly ProjectSheet[], set: readonly ProjectSheet[]): ProjectSheet[] {
  if (existing.length === 0) return [...set];
  const numbers = numberSheets([...existing.map((s) => ({ ...s, numberOverride: true })), ...set], numberingScheme());
  return set.map((s) => ({ ...s, number: numbers.get(s.id) ?? s.number }));
}

/** The sections the model suggests, cut on its ground plan. Empty until the geometry is there. */
export function sectionProposals(meshes: MeshData[] | null, bounds: AxisBounds | null): SectionProposal[] {
  const plan = groundPlan(useProjectStore.getState().views);
  const input = plan ? proposalInputForLevel(plan.level, meshes, bounds) : null;
  return input ? proposeSections(input) : [];
}

/** The section already made for `proposal`, else a new one on the ground plan. */
export function sectionForProposal(proposal: SectionProposal): string | null {
  const { views, levels } = useProjectStore.getState();
  const existing = views.find((v): v is SectionProjectView => v.kind === 'section' && v.through === proposal.label);
  if (existing) return existing.id;
  const plan = groundPlan(views);
  return plan ? createProposedSection(plan, levels, proposal) : null;
}

/** A set template (#21) the start is made by: its rules, and what the caller does with the rest of it once the set is there. */
export interface StartTemplate {
  rules: SetTemplate;
  extras(report: EnsureReport): void;
}

/**
 * Lay out the starting set on a project that has no set sheets yet (a room's
 * interior elevations, made first, do not count). Returns whether it did; a
 * project with set sheets is never touched.
 */
export function startDrawingSet(meshes: MeshData[] | null, bounds: AxisBounds | null, template?: StartTemplate, perSheet?: DrawingsPerSheet): boolean {
  if (!bounds || useProjectStore.getState().sheets.some(isSetSheet)) return false;
  // A project still carrying the untouched English default name takes the active language's, once, as it is started.
  const { name, dirty } = useProjectStore.getState();
  const untitled = resolve('names.project.untitled');
  if (!dirty && name === EMPTY_PROJECT.name && untitled !== name) useProjectStore.setState({ name: untitled });
  // The names about to be stored are in this language (English for an interface language the engine has no names in): record it, once, so a command-line build of the project names a set the same way. Names already stored are not touched.
  if (useProjectStore.getState().language === undefined) useProjectStore.setState({ language: nameLanguageOf(getLocale()) ?? 'en' });
  // The set a model opens with is the project's starting state, not something the person did: it is no undo step (#293).
  let added = 0;
  const fresh = useProjectStore.getState().sheets.length === 0;
  runAsStartingState(() => {
    const report = ensureDrawingSet(meshes, bounds, { onOpen: true, ...(perSheet ? { perSheet } : {}), ...(template ? { setTemplate: template.rules } : {}) });
    added = report.sheetsAdded;
    template?.extras(report);
  });
  // The automatic set on an empty project is remembered, so a model that arrives after it lays it out again (`starting-set.ts`).
  if (added > 0 && fresh && !template) rememberStartingSet(useProjectStore.getState(), perSheet);
  else forgetStartingSet();
  return added > 0;
}

/**
 * A model arrived after the starting set was laid out (#863: several models open one after the other, and the set
 * starts on the first): while the project is still that set, untouched, lay it out again for every loaded model, as
 * if they had all been there at the start. Returns whether it did. A set the person has worked on is kept.
 */
export function restartDrawingSet(meshes: MeshData[] | null, bounds: AxisBounds | null): boolean {
  const set = startingSet();
  const now = useProjectStore.getState();
  if (!set || !bounds || !meshes || meshes.length === 0 || !hasNewModel(set, now)) return false;
  if (!isUntouched(set, now)) {
    forgetStartingSet();
    return false;
  }
  // The views a project starts with for these levels (`syncProjectWithModels` on an empty project), then the start itself.
  runAsStartingState(() => useProjectStore.setState({ views: withDefaultTemplates([], defaultViews(now.levels), now.viewTemplates), sheets: [] }));
  return startDrawingSet(meshes, bounds, undefined, set.perSheet);
}

// ---- Make the set whole (the one planner behind the Wall's start and DRAFTSET) ----

const state = () => useProjectStore.getState();

/** The template each series of the set starts its new sheets from, as the project chose; a series without one is absent. */
export function seriesTemplates(): Partial<Record<TemplateSeries, SheetTemplate>> {
  const { seriesTemplates: chosen = {}, sheetTemplates = [] } = state();
  return Object.fromEntries(Object.entries(chosen).flatMap(([series, id]) => { const t = findTemplate(id, sheetTemplates); return t ? [[series, t]] : []; }));
}

export interface EnsureReport {
  viewsAdded: number;
  viewsExisting: number;
  sheetsAdded: number;
  sheetsExisting: number;
  /** Numbers of the sheets added. */
  addedSheetNumbers: string[];
  /** Things the person should know: no storeys, a group that does not fit its paper. */
  notes: Reason[];
}

export interface EnsureOptions {
  /** On open: a project that already has sections is not given proposed ones. */
  onOpen?: boolean;
  /** Make the sheets by a set template's rules (#21) instead of the automatic grouping; the views are the same. */
  setTemplate?: SetTemplate;
  /** How many drawings a sheet of a set made new holds; absent: two. */
  perSheet?: DrawingsPerSheet;
}

/**
 * One plan per level no plan is of yet (`levelsWithoutPlan`, as the engine's `Planner.plans`: two buildings' storeys of one
 * stated elevation at different heights are two levels, each with its plan); a model with no storeys gets one cut at mid-height.
 */
function ensurePlans(extent: AxisBounds, report: EnsureReport): void {
  const { levels } = state();
  if (levels.length === 0) {
    if (state().views.some((v) => v.kind === 'plan')) return;
    const height = midHeight(extent);
    report.notes.push({ key: 'draftSet.note.noStoreys', params: { height } });
    addProjectView({ kind: 'plan', name: resolveName('names.view.plan'), cutHeight: height, level: { name: resolveName('names.view.plan'), elevation: extent.min.y, storeyGlobalIds: [] }, orientation: 'building' });
    report.viewsAdded++;
    return;
  }
  const plans = state().views.filter((v): v is PlanProjectView => v.kind === 'plan');
  const missing = levelsWithoutPlan(plans, [...levels].sort((a, b) => a.elevation - b.elevation));
  report.viewsExisting += levels.length - missing.length;
  for (const level of missing) {
    addProjectView({ kind: 'plan', name: level.name, cutHeight: defaultPlanCutHeight(level, levels), level: { name: level.name, elevation: level.elevation, storeyGlobalIds: [...level.storeyGlobalIds] }, orientation: 'building' });
    report.viewsAdded++;
  }
}

/** The four elevations, each plane just inside its facade and each seeing through the building; a depth or plane already set stays. */
function ensureElevations(extent: AxisBounds, report: EnsureReport): void {
  for (const direction of ELEVATION_DIRECTIONS) {
    const found = state().views.find((v) => v.kind === 'elevation' && v.direction === direction && !v.interior);
    if (!found) {
      addProjectView({ kind: 'elevation', name: elevationName(direction), direction, ...elevationDefaults(direction, extent) });
      report.viewsAdded++;
      continue;
    }
    report.viewsExisting++;
    // One with a plane of its own keeps it; one with none is placed as a new one is, square to a turned building (`elevationDefaults`).
    if (found.kind !== 'elevation' || found.plane) continue;
    const placed = found.planeOffset === undefined ? elevationDefaults(direction, extent) : null;
    if (found.viewDepth == null) updateProjectView(found.id, { viewDepth: placed?.viewDepth ?? elevationDepth(direction, extent) });
    if (placed) updateProjectView(found.id, placed.plane ? { plane: placed.plane } : { planeOffset: placed.planeOffset });
  }
}

/** The sections the starting set draws, made if missing; one with no depth of its own sees to the far side of the building. */
function ensureSections(meshes: MeshData[] | null, extent: AxisBounds, options: EnsureOptions, report: EnsureReport): void {
  if (options.onOpen && state().views.some((v) => v.kind === 'section')) return;
  for (const proposal of sectionProposals(meshes, extent).slice(0, SET_SECTIONS)) {
    const had = state().views.some((v) => v.kind === 'section' && v.through === proposal.label);
    const id = sectionForProposal(proposal);
    if (!id) continue;
    if (had) report.viewsExisting++;
    else report.viewsAdded++;
    if (state().views.find((v) => v.id === id)?.viewDepth == null) updateProjectView(id, { viewDepth: proposalDepth(proposal, extent) });
  }
}

/** A plan with no scale of its own takes the one it is drawn at on its sheet, so what is drawn on it is sized for that scale. */
function ensurePlanScales(extent: AxisBounds, setTemplate?: SetTemplate): void {
  const plans = state().views.filter((v): v is PlanProjectView => v.kind === 'plan' && !v.detail);
  const onSheet = new Map(state().sheets.flatMap((s) => (s.viewports ?? []).map((vp) => [vp.viewId, vp.scale] as const)));
  const planned = state().sheets.some(isSetSheet) ? [] : setTemplate ? applySetTemplate(setTemplate, { views: plans, extent }).sheets : buildDrawingSet({ views: plans, extent, templates: seriesTemplates() });
  const plannedScale = new Map(planned.flatMap((s) => (s.viewports ?? []).map((vp) => [vp.viewId, vp.scale] as const)));
  for (const plan of plans) {
    const scale = onSheet.get(plan.id) ?? plannedScale.get(plan.id);
    if (scale !== undefined && plan.scale === undefined && !state().drafts.some((d) => d.viewId === plan.id)) updateProjectView(plan.id, { scale });
  }
}

/** A section or an elevation with no scale of its own takes the one its sheet draws it at (`sheetScales`), unless something is drawn on it already. */
function ensureSheetScales(): void {
  for (const [id, scale] of sheetScales(state().views, state().sheets)) if (!state().drafts.some((d) => d.viewId === id)) updateProjectView(id, { scale });
}

/** Every drawing not on a sheet yet, hung where it belongs. */
function ensureSheets(extent: AxisBounds, report: EnsureReport, { setTemplate, perSheet }: EnsureOptions): void {
  const hung = new Set(state().sheets.flatMap((s) => (s.viewports ?? []).map((vp) => vp.viewId)));
  const loose = state().views.filter((v) => !hung.has(v.id));
  const before = state().sheets;
  report.sheetsExisting = before.length;
  let sheets = before;
  if (!before.some(isSetSheet)) {
    // No set yet: lay it all out, beside any interior elevation sheets already there.
    const ruled = setTemplate ? applySetTemplate(setTemplate, { views: loose, extent, scheme: numberingScheme(), locale: getLocale() }) : null;
    report.notes.push(...(ruled?.notes ?? []));
    const set = withoutClashes(before, ruled ? ruled.sheets : buildDrawingSet({ views: loose, extent, templates: seriesTemplates(), scheme: numberingScheme(), perSheet }));
    if (set.length > 0) sheets = [...before, ...set];
  } else {
    for (const view of loose) {
      const next = withViewHung(sheets, state().views, view, extent, Date.now(), seriesTemplates(), numberingScheme());
      if (next) sheets = next.sheets;
    }
  }
  if (sheets === before) return;
  useProjectStore.setState({ sheets, dirty: true });
  // The title block is the project's, filled once: today's date where the project has none.
  seedProjectTitleBlock(modelTitleBlock());
  const known = new Set(before.map((s) => s.id));
  const added = sheets.filter((s) => !known.has(s.id));
  report.sheetsAdded = added.length;
  report.addedSheetNumbers = added.map((s) => s.number);
}

/**
 * Make the set whole for a building of `extent`, as one undo step. `meshes`
 * are the model's, for the rooms and the stair the sections pass through.
 */
export function ensureDrawingSet(meshes: MeshData[] | null, extent: AxisBounds, options: EnsureOptions = {}): EnsureReport {
  const report: EnsureReport = { viewsAdded: 0, viewsExisting: 0, sheetsAdded: 0, sheetsExisting: 0, addedSheetNumbers: [], notes: [] };
  runAsOneUndoStep(() => {
    ensurePlans(extent, report);
    ensureFoundationReach(meshes);
    ensureElevations(extent, report);
    ensurePlanScales(extent, options.setTemplate);
    ensureSections(meshes, extent, options, report);
    ensureSheets(extent, report, options);
    ensureSheetScales();
    if (options.onOpen) ensureViewTemplates();
  });
  for (const group of groupsThatDoNotFit(state().views, extent)) report.notes.push({ key: 'draftSet.note.noFit', params: { kind: group } });
  return report;
}

/** Lay every sheet of `group` out again at `scale`. */
export function setGroupScale(group: SetGroup, scale: number, extent: ModelExtent): void {
  const { sheets, views } = useProjectStore.getState();
  runAsOneUndoStep(() => useProjectStore.setState({
    sheets: sheets.map((sheet) => {
      if (sheetGroup(sheet) !== group) return sheet;
      const members = (sheet.viewports ?? []).flatMap((vp) => views.find((v) => v.id === vp.viewId) ?? []);
      const sizes = members.map((v) => viewExtent(v, extent));
      return { ...sheet, viewports: placeViewports(members, sizes, scale, sheet, extent) };
    }),
    dirty: true,
  }));
}

/** The scale the sheets of `group` are drawn at, when they all share one. */
export function groupScale(group: SetGroup, sheets: readonly ProjectSheet[] = useProjectStore.getState().sheets): number | null {
  const scales = new Set(sheets.filter((s) => sheetGroup(s) === group).flatMap((s) => (s.viewports ?? []).map((v) => v.scale)));
  return scales.size === 1 ? [...scales][0] : null;
}

/** Show `viewId` in the slot of `viewportId`, keeping the slot's place and scale. */
export function swapViewportView(sheetId: string, viewportId: string, viewId: string): void {
  const { sheets } = useProjectStore.getState();
  runAsOneUndoStep(() => useProjectStore.setState({
    sheets: sheets.map((s) => (s.id !== sheetId ? s : { ...s, viewports: (s.viewports ?? []).map((v) => (v.id === viewportId ? { ...v, viewId, width: 0, height: 0, center: null } : v)) })),
    dirty: true,
  }));
}

/** Hang `viewId` on the set (`withViewHung`); returns the sheet it went on, or null when it already hangs or cannot. */
export function hangView(viewId: string, extent: ModelExtent): string | null {
  const { sheets, views } = useProjectStore.getState();
  const view = views.find((v) => v.id === viewId);
  const hung = view ? withViewHung(sheets, views, view, extent, Date.now(), seriesTemplates(), numberingScheme()) : null;
  if (!hung) return null;
  useProjectStore.setState({ sheets: hung.sheets, dirty: true });
  return hung.sheetId;
}

/** A new sheet in the schedules series, named `name` and numbered after the sheets there are, on the series' template; it holds no viewport yet. */
export function bareScheduleSheet(name: string): ProjectSheet {
  const template = seriesTemplates().schedules;
  const start = template ? templateFields(template) : { paper: SET_PAPER, orientation: 'landscape' as const };
  return { id: freshProjectId('sheet'), number: nextNumber(state().sheets, 'schedules', numberingScheme()), series: 'schedules', name, createdAt: Date.now(), ...start };
}

/**
 * Hang a schedule or a legend on a sheet of its own in the A-6xx series, named `name`: `itemId` centred in the drawing area.
 * A schedule that fits its viewport (`fit`) instead takes the whole drawing area as its box. A joinery schedule (`fit.data`)
 * is checked to fit: on a paper too small for even one band at its scale the sheet is made the next larger paper that holds
 * it, and the bands that do not fit the box's height continue on further sheets (`schedule-fit`). A column table's pages are
 * counted from its rows when the sheet draws it (`useSheetSchedules`).
 */
function hangOnSheetOfItsOwn(itemId: string, name: string, fit?: { data?: ScheduleData; scale: number }): string {
  const { sheets } = useProjectStore.getState();
  const placed = sheets.find((s) => (s.viewports ?? []).some((vp) => vp.viewId === itemId));
  if (placed) return placed.id;
  const bare = bareScheduleSheet(name);
  const paper = fit?.data ? paperHolding(bare, fit.data, fit.scale) : bare.paper;
  const sheet: ProjectSheet = { ...bare, paper };
  const area = fit ? sheetDrawingArea(sheet) : drawingArea(sheet);
  const box = fit ? { width: area.w, height: area.h } : { width: 0, height: 0 };
  sheet.viewports = [{ id: freshProjectId('viewport'), viewId: itemId, x: area.x + area.w / 2, y: area.y + area.h / 2, scale: fit?.scale ?? 50, ...box, center: null }];
  useProjectStore.setState({ sheets: [...sheets, sheet], dirty: true });
  if (fit?.data) syncSchedulePages(itemId, pagesIn(fit.data, fit.scale, area));
  return sheet.id;
}

/**
 * Hang a schedule (doors and windows, the material takeoff, the finishes, the
 * types or the urban indicators) on a sheet of its own in the schedules series
 * (A-6xx by default), named after it. Every kind but the register fills the
 * sheet's drawing area and continues on A-6xx.1… when its bands or rows do not
 * fit. Returns the sheet's id; a schedule already on a sheet returns that
 * sheet. `data` stands in for the model's joinery schedule data.
 */
export function hangSchedule(scheduleId: string, data?: ScheduleData): string | null {
  const schedule = useProjectStore.getState().schedules?.find((s) => s.id === scheduleId);
  if (!schedule) return null;
  const scale = schedule.scale ?? 50;
  if (!isFittedSchedule(schedule)) return hangOnSheetOfItsOwn(scheduleId, schedule.name);
  return hangOnSheetOfItsOwn(scheduleId, schedule.name, { scale, data: isJoinerySchedule(schedule) ? scheduleDataOf(schedule, data ? () => data : undefined) : undefined });
}

/** Hang a legend the same way (`hangSchedule`); a legend already on a sheet returns that sheet. */
export function hangLegend(legendId: string): string | null {
  const legend = useProjectStore.getState().legends?.find((l) => l.id === legendId);
  return legend ? hangOnSheetOfItsOwn(legendId, legend.name) : null;
}

/** A new schedule hung on the set (`hangSchedule`); returns its sheet. */
export function addScheduleToSet(kind: ProjectSchedule['kind'], name: string): string {
  const id = hangSchedule(addSchedule(kind, name));
  if (!id) throw new Error('a schedule just added was not found');
  return id;
}

export { setSheetFormat, type SheetFormatPatch } from './sheet-format-actions';
export { addRegisterToSet, registerNumber, syncRegisterPages } from './drawing-register-actions';
