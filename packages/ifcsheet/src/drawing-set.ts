/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The drawing set a model starts with: its views put on sheets, grouped by
 * kind, each group at the one scale all its sheets fit at (a pair too wide for the set's paper goes one to a sheet, `set-split.ts`). Plans two to a
 * sheet (A-101…), elevations south and north then east and west (A-201,
 * A-202), sections two to a sheet (A-301…). The person starts by taking away
 * what they do not need, not by building it.
 *
 * Pure: views and the model's extent in, sheets out. A view's size on paper
 * is estimated from the model's extent, so the set is laid out before any
 * drawing is generated; a viewport fits its drawing once that exists.
 */

import { nameOf, type EngineNameKey } from './names.js';
import { paperMm } from './paper.js';
import { drawingAreaIn, frameOf, type Rect } from './sheet-frame.js';
import { templateFields } from './sheet-templates.js';
import { fitViewportBox, SHEET_SCALES } from './viewport-fit.js';
import { freshProjectId } from './ids.js';
import { packedRows, type DrawingsPerSheet } from './set-pack.js';
import { setLayout } from './set-split.js';
import { fitsOnSheet, gridPlaces } from './sheet-grid.js';
import { viewCentre } from './view-centre.js';
import { squareAcross, viewTurn, type SquareFrame } from './plan-orientation.js';
import { facadeLength } from './square-elevation.js';
import { groundedViewExtent, type GroundReach } from './ground-frame.js';
import { GROUND_OVERHANG_M } from './ground.js';
import { GAP_MM, PLAN_MARK_ROOM_MM, TITLE_ROOM_MM, arrangementOf, fitsScale, rowFit, titleRoomOf } from './row-fit.js';
import { SMALL_MODEL_SCALES, isSmallModel } from './small-model.js';
import { titleRowWidth } from './view-title.js';
import { DEFAULT_SCHEME, nextNumber, numberGroupOf, numberSheets } from './numbering.js';
import type { ElevationDirection, NumberingScheme, Paper, PaperSize, ProjectSheet, ProjectView, SheetTemplate, SheetViewport, TemplateSeries } from './document.js';

/** The scales a set chooses among, most detailed first. */
export const SET_SCALES = [50, 100, 200] as const;
/**
 * The scales a set falls back to, most detailed first, when its drawings are larger than the largest paper at the
 * last set scale: the offered scales coarser than it (1:250 … 1:10000), so a large site is drawn whole on its sheet
 * instead of overrunning it at 1:200.
 */
const FALLBACK_SCALES: readonly number[] = SHEET_SCALES.filter((s) => s > SET_SCALES[SET_SCALES.length - 1]);
/** The paper a sheet is read on when it names none. */
export const SET_PAPER: PaperSize = 'A2';
/** The papers a set is made on, smallest first (A4 is too small for a set). */
export const SET_PAPERS: readonly PaperSize[] = ['A3', 'A2', 'A1', 'A0'];
/** A paper is accepted when its drawings reach at least this scale (1:100). */
export const TARGET_SCALE = 100;
export { GAP_MM, TIGHT_GAP_MM, TITLE_ROOM_MM, fitsScale, rowFit, rowGap, type Arrangement, type RowFit } from './row-fit.js';

/** The model's extent in the viewer frame, metres (X east, Y up, Z south). */
export interface ModelExtent {
  min: { x: number; y: number; z: number };
  max: { x: number; y: number; z: number };
  /** The building squared on the sheet (`plan-orientation.ts`): the turn a plan square to it is drawn at and its footprint's box there; absent when the building is square to the world (or its rotation is not known), so every plan is drawn on the world's axes. */
  square?: SquareFrame;
  /** The terrain the building stands on (`groundReachOf`), set when the model has one: a facade elevation and a section frame it too (#557). */
  ground?: GroundReach;
}

/** `interiors`: a room's interior elevations (A-4xx), kept apart from the facade elevations so each group is scaled on its own. */
export type SetGroup = 'plans' | 'elevations' | 'sections' | 'interiors' | 'schedules';

/** What the drawing area depends on: a paper (landscape, the default frame), or a sheet's own paper, orientation and frame. */
export type SheetLayout = Paper | Pick<ProjectSheet, 'paper' | 'orientation' | 'frame' | 'columns'>;

const isSheetLike = (l: SheetLayout): l is Pick<ProjectSheet, 'paper' | 'orientation' | 'frame' | 'columns'> => typeof l === 'object' && !('kind' in l);

/** How many drawings a sheet's grid has across (`sheet-grid.ts`); undefined for a sheet laid out as a row or a column. */
const columnsOf = (l: SheetLayout): number | undefined => (isSheetLike(l) ? l.columns : undefined);

/** The paper, orientation and frame a new sheet starts with: the template's, else `paper` in landscape. */
function startOf(template: SheetTemplate | undefined, paper: PaperSize): Pick<ProjectSheet, 'paper' | 'orientation' | 'frame' | 'templateId'> {
  return template ? templateFields(template) : { paper, orientation: 'landscape' };
}

export { GROUND_TOLERANCE_M, groundPlan } from './ground-plan.js';
export { viewCentre } from './view-centre.js';

/** Width and height a view's drawing takes, metres, estimated from the model's extent. */
export function viewExtent(view: ProjectView, extent: ModelExtent): { w: number; h: number } {
  // A detail shows its rectangle only, an interior elevation its wall.
  const crop = view.detail ?? (view.kind === 'elevation' ? view.interior?.crop : undefined);
  if (crop) return { w: crop.max.x - crop.min.x, h: crop.max.y - crop.min.y };
  // The ground an elevation or a section draws lies outside the building: the frame holds it (#557).
  const grounded = groundedViewExtent(view, extent);
  if (grounded) return grounded;
  const dx = extent.max.x - extent.min.x;
  const dy = extent.max.y - extent.min.y;
  const dz = extent.max.z - extent.min.z;
  switch (view.kind) {
    case 'plan': {
      // A plan square to the building is as large as the building's footprint in its turned frame.
      const square = viewTurn(view, extent.square) ? extent.square : undefined;
      return square ? { w: square.max.x - square.min.x, h: square.max.y - square.min.y } : { w: dx, h: dz };
    }
    case 'elevation': { // a facade without terrain stands on a ground line that runs past the walls (`drawingWithGround`)
      const w = facadeLength(view, extent) + (view.interior ? 0 : 2 * GROUND_OVERHANG_M);
      return { w, h: dy };
    }
    case 'section': {
      // A cut runs across the plan; its drawing is as wide as the plan is along the cut.
      const n = view.plane.custom?.normal;
      // In a turned building, measured on its square footprint, which its world box overstates.
      if (n && extent.square) return { w: squareAcross(n, extent.square), h: dy };
      const across = n ? Math.abs(n[0]) * dz + Math.abs(n[2]) * dx : Math.max(dx, dz);
      return { w: across, h: dy };
    }
    default:
      return { w: dx, h: dy };
  }
}

/**
 * The drawing area of a sheet, paper mm: inside the frame, clear of the title
 * block. The one place "what fits on this paper" starts; a sheet passes itself.
 */
export function drawingArea(layout: SheetLayout = SET_PAPER): Rect {
  // A sheet that names no paper is drawn on A1 (`paperOf`), so its area is A1's.
  const l = isSheetLike(layout) ? { ...layout, paper: layout.paper ?? 'A1' } : { paper: layout };
  return drawingAreaIn(paperMm(l.paper, 'orientation' in l ? l.orientation : undefined), frameOf(l));
}

type Bounds = { min: { x: number; y: number }; max: { x: number; y: number } };

/** The drawing area of `layout` (mm) when a viewport box is larger than it; null when the box fits. */
export function overrun(box: { width: number; height: number }, layout: SheetLayout = SET_PAPER): { w: number; h: number } | null {
  const area = drawingArea(layout);
  return box.width > area.w || box.height > area.h ? { w: area.w, h: area.h } : null;
}

/** The most detailed offered scale (`SHEET_SCALES`) at which a drawing of `bounds` fits on `layout`; null when none does. */
export function detailedScaleThatFits(bounds: Bounds, layout: SheetLayout = SET_PAPER): number | null {
  return SHEET_SCALES.find((scale) => !overrun(fitViewportBox(bounds, scale), layout)) ?? null;
}

/**
 * The most detailed set scale at which `sizes` (metres) fit side by side in `area`. When none does, the most detailed
 * coarser offered scale that does (1:250 … 1:10000), and the coarsest offered scale when even that is too large.
 */
export function fittingScale(sizes: readonly { w: number; h: number }[], area: { w: number; h: number }): number {
  return SET_SCALES.find((scale) => fitsScale(sizes, area, scale))
    ?? FALLBACK_SCALES.find((scale) => fitsScale(sizes, area, scale))
    ?? FALLBACK_SCALES[FALLBACK_SCALES.length - 1];
}

/**
 * The paper a group of sheets is made on: the smallest of A3..A0 on which
 * every row of drawings reaches 1:100 or a more detailed scale. When none
 * does, the largest paper, and `fits` says whether the drawings are still
 * larger than it at the coarsest offered scale.
 */
export function choosePaper(rows: readonly (readonly { w: number; h: number }[])[]): { paper: PaperSize; fits: boolean } {
  for (const paper of SET_PAPERS) {
    const area = drawingArea(paper);
    // fittingScale is the least detailed scale when none fits, so a result at 1:100 or better is a fit.
    if (rows.every((sizes) => fittingScale(sizes, area) <= TARGET_SCALE)) return { paper, fits: true };
  }
  const paper = SET_PAPERS[SET_PAPERS.length - 1];
  const area = drawingArea(paper);
  return { paper, fits: rows.every((sizes) => fitsScale(sizes, area, fittingScale(sizes, area))) };
}

/**
 * Viewports for `views` across the drawing area of `layout` at `scale`: in one
 * row on a landscape area (stacked when only that fits, `rowFit`), one above the other on a portrait one, centred,
 * each centred on its drawing. With the model's `extent`, a view that has a
 * centre (`viewCentre`) is centred on that instead, the point its `sizes` were
 * measured around.
 */
export function placeViewports(views: readonly (Pick<ProjectView, 'id'> | ProjectView)[], sizes: readonly { w: number; h: number; titleRoom?: number }[], scale: number, layout: SheetLayout = SET_PAPER, extent?: ModelExtent | null): SheetViewport[] {
  const area = drawingArea(layout);
  const k = 1000 / scale;
  const columns = columnsOf(layout);
  const fit = columns ? null : rowFit(sizes, area, scale);
  const gap = fit?.gap ?? GAP_MM;
  const make = (view: Pick<ProjectView, 'id'> | ProjectView, x: number, y: number): SheetViewport => ({
    id: freshProjectId('viewport'), viewId: view.id, x, y, scale, width: 0, height: 0, center: extent && 'kind' in view ? viewCentre(view, extent) : null,
  });
  if (columns) return gridPlaces(sizes, area, scale, columns).map((at, i) => make(views[i], at.x, at.y));
  if ((fit?.arrangement ?? arrangementOf(area)) === 'column') {
    const heights = sizes.map((s) => s.h * k + titleRoomOf(s));
    const total = heights.reduce((a, b) => a + b, 0) + gap * Math.max(0, views.length - 1);
    let top = area.y + (area.h - total) / 2;
    return views.map((view, i) => {
      const vp = make(view, area.x + area.w / 2, top + (sizes[i].h * k) / 2);
      top += heights[i] + gap;
      return vp;
    });
  }
  const widths = sizes.map((s) => s.w * k);
  // A plan keeps room for its marks either side when the row has it (`PLAN_MARK_ROOM_MM`), so two plans' facing marks do not meet.
  const roomy = widths.map((w, i) => { const v = views[i]; return w + ('kind' in v && v.kind === 'plan' ? 2 * PLAN_MARK_ROOM_MM : 0); });
  const slots = roomy.reduce((a, b) => a + b, 0) + gap * (views.length + 1) <= area.w ? roomy : widths;
  // From one drawing's left edge to the next: its slot and the gap, or its title where that is longer (a small drawing), when the row has the room.
  const last = views.length - 1;
  const plain = slots.map((w, i) => (i < last ? w + gap : w));
  const titled = plain.map((step, i) => { const v = views[i]; return i < last && 'kind' in v ? Math.max(step, titleRowWidth(v.name, scale)) : step; });
  const sum = (steps: readonly number[]): number => steps.reduce((a, b) => a + b, 0);
  const steps = sum(titled) <= area.w ? titled : plain;
  let x = area.x + (area.w - sum(steps)) / 2;
  // The block is the drawings and their titles: centred as that, so the titles are as far from the title block as the drawings are from the top.
  const y = area.y + (area.h - Math.max(TITLE_ROOM_MM, ...sizes.map(titleRoomOf))) / 2;
  return views.map((view, i) => {
    const vp = make(view, x + slots[i] / 2, y);
    x += steps[i];
    return vp;
  });
}

/**
 * The scale `sizes` are drawn at on `layout`: `preferred` (the scale a detail
 * was made for) when it fits, else the most detailed set scale that does.
 * The one answer to "what scale fits these on this paper", for the starting
 * set, a view hung later and a sheet whose paper changed. With the `extent` of
 * a small model (`isSmallModel`), 1:5, 1:10 and 1:20 are tried before 1:50.
 */
export function scaleOn(sizes: readonly { w: number; h: number }[], layout: SheetLayout, preferred?: number, extent?: ModelExtent): number {
  const area = drawingArea(layout);
  const first = [...(preferred ? [preferred] : []), ...(extent && isSmallModel(extent) ? SMALL_MODEL_SCALES : [])];
  return [...first, ...SET_SCALES, ...FALLBACK_SCALES].find((scale) => fitsOnSheet(sizes, { columns: columnsOf(layout) }, area, scale)) ?? FALLBACK_SCALES[FALLBACK_SCALES.length - 1];
}

const ELEVATION_PAIRS: { directions: ElevationDirection[]; name: EngineNameKey }[] = [
  { directions: ['south', 'north'], name: 'names.sheet.elevationsSouthNorth' },
  { directions: ['east', 'west'], name: 'names.sheet.elevationsEastWest' },
];

function pairs<T>(items: readonly T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += 2) out.push(items.slice(i, i + 2));
  return out;
}

export interface SetInput {
  views: readonly ProjectView[];
  extent: ModelExtent;
  now?: number;
  /** The template a group's sheets start from; a group without one is made on the smallest paper that fits. */
  templates?: Partial<Record<TemplateSeries, SheetTemplate>>;
  /** The project's numbering; today's A-101 style when absent. */
  scheme?: NumberingScheme;
  /** How many drawings a sheet holds; absent: two. */
  perSheet?: DrawingsPerSheet;
}

/** One sheet of the set to be: its group, name and the drawings it holds. */
export interface SetRow {
  group: SetGroup;
  name: string;
  members: ProjectView[];
}

/** The rows of the starting set, in reading order: plans bottom storey first, elevations in pairs, sections in pairs. A group with nothing to show has no row. */
export function setRows(allViews: readonly ProjectView[]): SetRow[] {
  const rows: SetRow[] = [];
  // A detail, and the site plan, are hung where they are made, not by the starting set.
  const views = allViews.filter((v) => !v.detail && !(v.kind === 'plan' && v.site));
  const add = (group: SetGroup, name: string, members: ProjectView[]): void => {
    if (members.length > 0) rows.push({ group, name, members });
  };
  const plans = views.filter((v) => v.kind === 'plan').sort((a, b) => (a.kind === 'plan' && b.kind === 'plan' ? a.level.elevation - b.level.elevation : 0));
  pairs(plans).forEach((pair, i) => add('plans', plans.length > 2 ? nameOf('names.sheet.plansN', { n: i + 1 }) : nameOf('names.sheet.plans'), pair));
  ELEVATION_PAIRS.forEach(({ directions, name }) => {
    add('elevations', nameOf(name), directions.flatMap((d) => views.filter((v) => v.kind === 'elevation' && v.direction === d && !v.interior)));
  });
  const sections = views.filter((v) => v.kind === 'section');
  pairs(sections).forEach((pair, i) => add('sections', sections.length > 2 ? nameOf('names.sheet.sectionsN', { n: i + 1 }) : nameOf('names.sheet.sections'), pair));
  return rows;
}

/** The groups of the set whose drawings are still larger than their sheet at the coarsest offered scale on the largest paper. */
export function groupsThatDoNotFit(views: readonly ProjectView[], extent: ModelExtent): SetGroup[] {
  return [...setLayout(setRows(views), extent).papers].filter(([, p]) => !p.fits).map(([group]) => group);
}

/**
 * The sheets of the starting set. All are made on one paper, the smallest
 * that gives every drawing of the set 1:100 or better. All sheets of a group share one
 * scale, the most detailed at which every one of its sheets fits, so the
 * worst case decides (a building's elevations print at one scale). A group
 * with nothing to show makes no sheet. Each sheet records the group it
 * belongs to (`series`) and is numbered by the project's scheme.
 */
export function buildDrawingSet({ views, extent, now = Date.now(), templates = {}, scheme = DEFAULT_SCHEME, perSheet = 'two' }: SetInput): ProjectSheet[] {
  const { rows, papers } = setLayout(setRows(views), extent);
  const laid = rows.map((row) => {
    const start = startOf(templates[row.group], papers.get(row.group)?.paper ?? SET_PAPER);
    const sizes = row.members.map((v) => viewExtent(v, extent));
    return { ...row, start, sizes, own: scaleOn(sizes, start, undefined, extent) };
  });
  // Scales count up as they get coarser, so the largest number is the worst case.
  const shared = new Map<SetGroup, number>();
  for (const { group, own } of laid) shared.set(group, Math.max(shared.get(group) ?? 0, own));
  const put = perSheet === 'fit' ? packedRows(laid, shared, extent, new Set(laid.flatMap((r) => (templates[r.group] ? [r.group] : [])))) : laid;
  const sheets = put.map(({ group, name, members, start, sizes }) => ({
    id: freshProjectId('sheet'), number: '', series: group, name, createdAt: now, ...start,
    viewports: placeViewports(members, sizes, shared.get(group) ?? scaleOn(sizes, start, undefined, extent), start, extent),
  }));
  const numbers = numberSheets(sheets, scheme);
  return sheets.map((s) => ({ ...s, number: numbers.get(s.id) ?? s.number }));
}

/** The series a sheet is in: its group, or `details` (drafting views and details); `null` for general and other sheets. */
export function sheetSeries(sheet: Pick<ProjectSheet, 'number' | 'series'>): TemplateSeries | null {
  const group = numberGroupOf(sheet);
  return group === 'other' || group === 'general' ? null : group;
}

/** Which group a sheet of the set belongs to (`null`: details and other sheets). Sheets from older files are read from their A-1xx / A-2xx / A-3xx / A-4xx / A-6xx number. */
export function sheetGroup(sheet: Pick<ProjectSheet, 'number' | 'series'>): SetGroup | null {
  const group = numberGroupOf(sheet);
  return group === 'other' || group === 'details' || group === 'general' ? null : group;
}

/** Whether a sheet belongs to the drawing set the program lays out: every sheet but a room's interior elevations. */
export function isSetSheet(sheet: Pick<ProjectSheet, 'number' | 'series'>): boolean {
  return sheetGroup(sheet) !== 'interiors';
}

/** The group a view's sheet belongs to, and its number series' first number. */
export function groupOfView(view: ProjectView): SetGroup | null {
  if (view.kind === 'plan') return 'plans';
  if (view.kind === 'elevation') return view.interior ? 'interiors' : 'elevations';
  if (view.kind === 'section') return 'sections';
  return null;
}

const GROUP_NAMES: Record<SetGroup, EngineNameKey> = { plans: 'names.sheet.plans', elevations: 'names.sheet.elevations', sections: 'names.sheet.sections', interiors: 'names.sheet.interiors', schedules: 'names.sheet.schedules' };
/** Drawings a set sheet holds before a new one is started. */
export const PER_SHEET = 2;

/**
 * `sheets` with `view` hung where it belongs: beside the others on the last
 * sheet of its group while that has room, else on a new sheet numbered next
 * in the group's series. The sheet it lands on is laid out again at the scale
 * that fits. `null` for a view that has no group (3D) or is already hung.
 */
export function withViewHung(
  sheets: readonly ProjectSheet[], views: readonly ProjectView[], view: ProjectView, extent: ModelExtent, now = Date.now(),
  templates: Partial<Record<TemplateSeries, SheetTemplate>> = {}, scheme: NumberingScheme = DEFAULT_SCHEME,
): { sheets: ProjectSheet[]; sheetId: string } | null {
  if (sheets.some((s) => (s.viewports ?? []).some((vp) => vp.viewId === view.id))) return null;
  if (view.detail) return withDetailHung(sheets, view, extent, now, scheme, templates.details);
  if (view.kind === 'plan' && view.site) return withSitePlanHung(sheets, view, extent, now, scheme);
  const group = groupOfView(view);
  if (!group) return null;
  const layOut = (sheet: ProjectSheet, members: ProjectView[]): ProjectSheet => {
    const sizes = members.map((v) => viewExtent(v, extent));
    return { ...sheet, viewports: placeViewports(members, sizes, scaleOn(sizes, sheet, undefined, extent), sheet, extent) };
  };
  const inGroup = sheets.filter((s) => sheetGroup(s) === group);
  const last = inGroup.at(-1);
  if (last && (last.viewports?.length ?? 0) < PER_SHEET) {
    const members = [...(last.viewports ?? []).flatMap((vp) => views.find((v) => v.id === vp.viewId) ?? []), view];
    return { sheets: sheets.map((s) => (s.id === last.id ? layOut(s, members) : s)), sheetId: last.id };
  }
  // The new sheet starts from its series' template, else is made like the group's last sheet, else on the smallest paper that suits it.
  const start = templates[group] ? startOf(templates[group], SET_PAPER)
    : last ? { paper: last.paper ?? SET_PAPER, orientation: last.orientation ?? 'landscape', ...(last.frame ? { frame: last.frame } : {}), ...(last.templateId ? { templateId: last.templateId } : {}) }
      : startOf(undefined, choosePaper([[viewExtent(view, extent)]]).paper);
  const sheet = layOut({ id: freshProjectId('sheet'), number: nextNumber(sheets, group, scheme), series: group, name: nameOf(GROUP_NAMES[group]), createdAt: now, ...start }, [view]);
  return { sheets: [...sheets, sheet], sheetId: sheet.id };
}

/**
 * The site plan hangs on a sheet of its own, first of the set (A-001…), at
 * its own scale (1:200) on the smallest set paper that holds the building
 * with room around it for the plot, else at the scale that fits.
 */
function withSitePlanHung(sheets: readonly ProjectSheet[], view: ProjectView, extent: ModelExtent, now: number, scheme: NumberingScheme): { sheets: ProjectSheet[]; sheetId: string } {
  const sizes = [{ w: viewExtent(view, extent).w * 2, h: viewExtent(view, extent).h * 2 }]; // the plot needs as much room again as the building
  const scale = view.scale ?? 200;
  const paper = SET_PAPERS.find((p) => fitsScale(sizes, drawingArea(p), scale)) ?? SET_PAPERS[SET_PAPERS.length - 1];
  const area = drawingArea(paper);
  const fitting = fitsScale(sizes, area, scale) ? scale : SHEET_SCALES.find((s) => fitsScale(sizes, area, s)) ?? scale;
  // a little above the middle: the site balance goes under it
  const sheet: ProjectSheet = {
    id: freshProjectId('sheet'), number: nextNumber(sheets, 'general', scheme), series: 'general', name: view.name, createdAt: now, paper, orientation: 'landscape',
    viewports: [{ id: freshProjectId('viewport'), viewId: view.id, x: area.x + area.w / 2, y: area.y + area.h / 2 - 15, scale: fitting, width: 0, height: 0, center: null }],
  };
  return { sheets: [...sheets, sheet], sheetId: sheet.id };
}

/**
 * A detail hangs on a sheet of its own in the details series (A-501… by default), on the
 * template's paper or else the smallest paper it fits, at the scale it was
 * made for when that fits, else the most detailed set scale that does.
 */
function withDetailHung(sheets: readonly ProjectSheet[], view: ProjectView, extent: ModelExtent, now: number, scheme: NumberingScheme, template?: SheetTemplate): { sheets: ProjectSheet[]; sheetId: string } {
  const sizes = [viewExtent(view, extent)];
  const start = startOf(template, choosePaper([sizes]).paper);
  const sheet: ProjectSheet = {
    id: freshProjectId('sheet'), number: nextNumber(sheets, 'details', scheme), series: 'details', name: view.name, createdAt: now, ...start,
    viewports: placeViewports([view], sizes, scaleOn(sizes, start, view.scale), start, extent),
  };
  return { sheets: [...sheets, sheet], sheetId: sheet.id };
}
