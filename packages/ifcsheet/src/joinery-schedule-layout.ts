/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A joinery schedule laid out on paper (millimetres, y down), as the list a
 * drawing set carries: one card per type — its mark, its elevation seen from
 * the interior with the opening symbols and the hardware scheme (hinges,
 * handles) at the schedule's scale, dimensioned — over the rows of data. Given
 * `views` (cut from the element's own mesh, `joinery-element-views.ts`) a card draws
 * those instead, front, plan and section, with the opening symbol overlaid;
 * without them the generated symbol. The rows:
 * name, size, operation, sill, count per level, total, U value, fire rating.
 * A label column runs down the left; cards wrap into bands under a maximum
 * width. Pure: the screen tab, sheets, SVG and DXF all draw these primitives. This is the one copy of the layout: the app's
 * `joinery/schedule-layout.ts` re-exports it and `ifcsheet build --project` prints a placed joinery schedule with it (#581).
 */

import { handsText, type HandWord } from './joinery-hands.js';
import { sillsOf } from './joinery-sill.js';
import { normalisedPanels, type PanelOperation } from '@ifc-lite/create';
import { elevationSymbol, strokeBounds, type OpeningConvention } from './joinery-symbols.js';
import { occurrenceMark, type ScheduleData, type ScheduleEntry } from './joinery-schedule.js';
import type { ElementViews } from './joinery-element-views.js';
import { planRoom, sectionRoom, viewPrims, viewRegions, type ViewRegion } from './joinery-element-views-layout.js';
import { fitText } from './title-block-template.js';
import type { ExportCell, ExportTable } from './schedule-csv.js';
import { PAD, pageTitle } from './paged-table.js';
import { fireOf, thermalOf } from './joinery-custom-props.js';
import { markCell, occurrenceMarkFor, MARK_ROW as MARK_ID } from './element-mark.js';
import { isOverridableRow, joineryCellText, joineryOverrideOf, levelRowId, overrideNumbers, typeIdentityOf, type JoineryCellOverride, type TypeFacts } from './joinery-overrides.js';
import { modelRowLabel, modelRowNumber, modelRowText } from './joinery-model-rows.js';
import { shownRows, symbolsShown, textRowId } from './schedule-content.js';
import { textCellText } from './schedule-text.js';
import { typeEntryId, typedSillOf } from './joinery-type-config.js';
import type { ScheduleCell, ScheduleLayout, SchedulePrim } from './schedule-prim.js';
import { sheetNumber } from './sheet-number.js';
import type { SheetLocale } from './units-and-numbers.js';

export interface ScheduleLabels {
  /** The language the U value is written in on paper ("1,1" in Romanian); the CSV and XLSX keep the plain number. */
  locale: SheetLocale;
  title: string;
  mark: string;
  name: string;
  size: string;
  operation: string;
  sill: string;
  total: string;
  uValue: string;
  fire: string;
  /** What a row read from the model prints for a type whose elements differ in it (#446). Default: `varies`. */
  varies?: string;
  /** A panel operation's short name. */
  op: (op: PanelOperation) => string;
  /** The short word of a hand in a count of them ("right 3 / left 2"). Default: English. */
  hand?: (word: HandWord) => string;
}

export interface ScheduleLayoutOptions {
  /** Scale of the drawings: 50 = 1:50. */
  scale?: number;
  /** Cards wrap past this width (mm): the viewport's width. */
  maxWidth?: number;
  /** Bands that do not fit this height (mm) go on the next page; at least one band is kept per page. Absent: all on one. */
  maxHeight?: number;
  /** The page to lay out, from 0 (`pages` of the result says how many there are). */
  page?: number;
  /** The word for "continued" in the user's language, written in the title of every page after the first. */
  continued?: string;
  /**
   * Front, plan and section cut from the real geometry, by entry key. An entry
   * with views draws them (with the opening symbol overlaid); one without draws
   * the generated symbol.
   */
  views?: ReadonlyMap<string, ElementViews>;
  /** The project's opening-line convention (`openingLines`): where the opening symbols' lines point. Default `handle`, the project's own default. */
  convention?: OpeningConvention;
}

const LABEL_W = 34;
const ROW = 6;
const MARK_ROW = 10;
const PEN = { frame: 0.35, grid: 0.18, drawing: { cut: 0.35, outline: 0.25, thin: 0.13 } } as const;
const TEXT = 2.5;
const TITLE_H = 10;
const BAND_GAP = 8;
const DEFAULT_MAX_WIDTH = 380;

export function operationText(entry: ScheduleEntry, labels: ScheduleLabels): string {
  if (!entry.spec) return handsText(entry.occurrences, labels) ?? '—';
  const ops = [...new Set(normalisedPanels(entry.spec).map((p) => p.operation))];
  return ops.map(labels.op).join(' + ');
}

interface TableRowSpec {
  /** The row's id when it is one of the model's (`ROW_IDS`): a text row has none. */
  id?: string;
  label: string;
  value: (e: ScheduleEntry) => string;
  strong?: boolean;
  /** Typed in by hand (`ScheduleData.textRows`): fitted to its cell instead of shrunk by length. */
  text?: boolean;
  /** The row in the CSV and XLSX: its column headings (the label by default) and, per type, one cell for each, figures unformatted. */
  heads?: readonly string[];
  raw?: (e: ScheduleEntry) => ExportCell[];
  /** The row holds figures (right-aligned in the XLSX); `sum`: the export's total row adds them up. */
  num?: boolean;
  sum?: boolean;
}

const mm = (m: number): number => Math.round(m * 1000);

/**
 * The sill height a window's row prints, metres, or null. An entry configured from an IFC type (#448) starts with the kind's default
 * sill, which the model never stated, so until the user types one (900 included) it prints the sill its elements are measured at, marked
 * with ≈ as a measured size is; so does a type nobody configured. Windows of one type at different heights print each of them.
 */
const sillCell = (e: ScheduleEntry, varies: string): { text: string; raw: ExportCell } => {
  if (e.kind !== 'window') return { text: '—', raw: null };
  const typed = !e.spec ? null : e.spec.id?.startsWith(typeEntryId('')) ? typedSillOf(e.spec) : e.spec.sillHeight;
  if (typed !== null) return { text: String(mm(typed)), raw: mm(typed) };
  const sills = sillsOf(e.occurrences);
  if (sills === 'varies') return { text: varies, raw: varies };
  const listed = sills.map(mm).join(' / ');
  return sills.length === 0 ? { text: '—', raw: null } : { text: `≈ ${listed}`, raw: sills.length === 1 ? mm(sills[0]) : listed };
};

/**
 * The rows of the table in the order the schedule's content choice puts them (`shownRows`, the engine's: the layout, and every
 * reader of the choice, agree). By default: name, size, operation, sill, the count per level, total, U value, fire rating, then the
 * user's own text rows. The CSV and XLSX read the same list (`joineryExport`), so the file has the rows the sheet prints.
 */
function rows(data: ScheduleData, labels: ScheduleLabels & { widthMm?: string; heightMm?: string }): TableRowSpec[] {
  const typed = data.textRows ?? [];
  const model: Record<string, () => TableRowSpec[]> = {
    name: () => [{ label: labels.name, value: (e) => e.name }],
    size: () => [{
      // A size measured from the geometry (the IFC states none, #485) is marked with ≈ on that side alone; the CSV and the XLSX keep the figures.
      label: labels.size, value: (e) => `${e.measuredWidth ? '≈ ' : ''}${mm(e.width)} × ${e.measuredHeight ? '≈ ' : ''}${mm(e.height)}`,
      heads: [labels.widthMm ?? 'Width (mm)', labels.heightMm ?? 'Height (mm)'], raw: (e) => [mm(e.width), mm(e.height)], num: true,
    }],
    operation: () => [{ label: labels.operation, value: (e) => operationText(e, labels), raw: (e) => [e.spec ? operationText(e, labels) : handsText(e.occurrences, labels)] }],
    sill: () => [{ label: labels.sill, value: (e) => sillCell(e, labels.varies ?? 'varies').text, raw: (e) => [sillCell(e, labels.varies ?? 'varies').raw], num: true }],
    levels: () => data.levels.map((level) => ({ id: levelRowId(level), label: level, value: (e: ScheduleEntry) => String(e.counts[level] ?? ''), raw: (e: ScheduleEntry) => [e.counts[level] ?? null], num: true, sum: true })),
    total: () => [{ label: labels.total, value: (e) => String(e.total), strong: true, raw: (e) => [e.total], num: true, sum: true }],
    u: () => [{
      label: labels.uValue, value: (e) => { const u = thermalOf(e.spec); return u !== undefined ? sheetNumber(labels.locale, u, 3, { trim: true, group: false }) : '—'; },
      raw: (e) => [thermalOf(e.spec) ?? null], num: true,
    }],
    fire: () => [{ label: labels.fire, value: (e) => fireOf(e.spec) ?? '—', raw: (e) => [fireOf(e.spec) ?? null] }],
  };
  // The properties and quantities the schedule lists (#446): a type's cell holds the value its elements share, else the word for "varies".
  for (const row of data.content?.properties ?? []) {
    model[row.id] = () => [{ label: modelRowLabel(row, data.content?.properties ?? []), value: (e) => modelRowText(e, row.id, labels.varies), raw: (e) => { const n = modelRowNumber(e, row.id); if (n !== null) return [n]; const t = modelRowText(e, row.id, labels.varies); return [t === '—' ? null : t]; }, ...(data.entries.some((e) => modelRowNumber(e, row.id) !== null) ? { num: true } : {}) }];
  }
  const ids = shownRows(data.content, { windows: data.entries.some((e) => e.kind === 'window'), textIds: typed.map((r) => r.id) });
  // The user's own rows: each type's text by the type's key, so a column that moves takes its text with it.
  const own = new Map(typed.map((row) => [textRowId(row.id), row]));
  return ids.flatMap((id): TableRowSpec[] => {
    const row = own.get(id);
    return row ? [{ label: row.label, value: (e) => textCellText(row, e.key), text: true, raw: (e) => [textCellText(row, e.key) || null] }] : (model[id]?.() ?? []).map((spec) => withTypedCell(spec, spec.id ?? id, data.overrides, groupsOf(data)));
  });
}

/**
 * The row with the cells the user typed over the model's text (#446, `data.overrides`): the cell prints the typed text, in the sheet and in the
 * CSV and the XLSX alike (`joineryCellText`, the engine's). Every row can be typed over, the measured ones too (#485): a count or a size typed over reads as figures in the CSV and the XLSX when it is a number.
 */
function withTypedCell(spec: TableRowSpec, id: string, overrides: readonly JoineryCellOverride[] | undefined, groups: readonly TypeFacts[]): TableRowSpec {
  if (!isOverridableRow(id) || !overrides?.length) return { ...spec, id };
  return {
    ...spec, id,
    value: (e) => joineryCellText(overrides, e, id, spec.value(e), groups),
    ...(spec.raw ? { raw: (e: ScheduleEntry) => { const o = joineryOverrideOf(overrides, e, id, groups); return o ? typedCells(o.value, spec) : spec.raw!(e); } } : {}),
  };
}

/** Every live group of the schedule's kind, a saved cell belonging to the nearest (#485): the whole schedule's groups that `scheduleOf` attaches, which a part of a split does not list alone. */
const groupsOf = (data: ScheduleData): readonly TypeFacts[] => data.groups ?? data.entries;

/** A typed cell in the CSV and the XLSX: figures where the row holds figures and the text reads as them (`1200 × 1500` in two columns), else the text in the first column. */
function typedCells(value: string, spec: TableRowSpec): ExportCell[] {
  const width = spec.heads?.length ?? 1;
  const nums = spec.num ? overrideNumbers(value) : [];
  if (nums.length === width) return nums;
  return [value || null, ...Array.from({ length: width - 1 }, () => null)];
}

/** The text the cell of `entry` in the row `id` prints under `data`'s typed cells (#446); pass the data without `overrides` for the model's own text. Empty when the schedule has no such row. */
export function cellTextOf(data: ScheduleData, labels: ScheduleLabels, entry: ScheduleEntry, id: string): string {
  return rows(data, labels).find((r) => r.id === id)?.value(entry) ?? '';
}

/** A dimension line between `a` and `b` (paper mm), its value written above (or left of) the line. */
function dimension(prims: SchedulePrim[], a: { x: number; y: number }, b: { x: number; y: number }, text: string): void {
  prims.push({ kind: 'line', x1: a.x, y1: a.y, x2: b.x, y2: b.y, w: PEN.grid });
  for (const p of [a, b]) prims.push({ kind: 'line', x1: p.x - 0.8, y1: p.y + 0.8, x2: p.x + 0.8, y2: p.y - 0.8, w: PEN.drawing.outline });
  const vertical = Math.abs(a.x - b.x) < 1e-6;
  if (vertical) prims.push({ kind: 'text', x: a.x - 1, y: (a.y + b.y) / 2, text, size: 2, anchor: 'middle', rotate: -90 });
  else prims.push({ kind: 'text', x: (a.x + b.x) / 2, y: a.y - 0.8, text, size: 2, anchor: 'middle' });
}

/** Labels for a measurement: only the number of rows depends on the data, never their text. */
const NO_LABELS: ScheduleLabels = { locale: 'en', title: '', mark: '', name: '', size: '', operation: '', sill: '', total: '', uValue: '', fire: '', op: () => '' };

/** The cards' sizes and how they split into bands and pages; what `joineryScheduleLayout` draws and `schedulePages` counts, so they cannot disagree. */
function plan(data: ScheduleData, options: ScheduleLayoutOptions) {
  const k = 1000 / (options.scale ?? 50);
  const maxWidth = options.maxWidth ?? DEFAULT_MAX_WIDTH;
  const rowCount = rows(data, NO_LABELS).length;
  const viewsOf = (e: ScheduleEntry) => options.views?.get(e.key);
  const cardW = (e: ScheduleEntry) => { const v = viewsOf(e); return Math.max(30, (v?.width ?? e.width) * k + 16 + (v ? sectionRoom(v, k) : 0)); };
  // Under the front view and its dimension: the plan, in the room the deepest one needs.
  // The header cells draw the elevation and the plan unless the schedule's content turns one off (`symbolsShown`): the cell is as tall as what it draws.
  const shown = symbolsShown(data.content);
  const planBlock = shown.plan ? Math.max(0, ...data.entries.map((e) => { const v = viewsOf(e); return v ? planRoom(v, k, e.spec) : 0; })) : 0;
  // Without the elevation the plan alone fills the cell (it starts 2 mm under the mark row); without either the cell is the mark row.
  const drawingH = shown.elevation ? Math.max(30, ...data.entries.map((e) => (viewsOf(e)?.height ?? e.height) * k + 14 + planBlock)) : Math.max(0, planBlock - 6);
  const bandH = MARK_ROW + drawingH + rowCount * ROW;
  const bands: ScheduleEntry[][] = [];
  let band: ScheduleEntry[] = [], used = LABEL_W;
  for (const e of data.entries) {
    if (band.length && used + cardW(e) > maxWidth) { bands.push(band); band = []; used = LABEL_W; }
    band.push(e);
    used += cardW(e);
  }
  if (band.length || bands.length === 0) bands.push(band);
  const perPage = options.maxHeight === undefined ? bands.length : Math.max(1, Math.floor((options.maxHeight - TITLE_H + BAND_GAP) / (bandH + BAND_GAP)));
  return { k, shown, viewsOf, cardW, planBlock, drawingH, bandH, bands, perPage, pages: Math.max(1, Math.ceil(bands.length / perPage)), maxCard: Math.max(0, ...data.entries.map(cardW)) };
}

/** How many pages `data` runs over in a box `maxWidth` × `maxHeight`: one per sheet the schedule takes. */
export function schedulePages(data: ScheduleData, options: ScheduleLayoutOptions): number {
  return plan(data, options).pages;
}

/** The smallest box that holds one band of `data` at its scale: any smaller and a card or a band cannot fit whole. */
export function scheduleMinBox(data: ScheduleData, options: Pick<ScheduleLayoutOptions, 'scale' | 'views'>): { width: number; height: number } {
  const p = plan(data, options);
  return { width: Math.ceil(LABEL_W + p.maxCard), height: Math.ceil(TITLE_H + p.bandH) };
}

export function joineryScheduleLayout(data: ScheduleData, labels: ScheduleLabels, options: ScheduleLayoutOptions = {}): ScheduleLayout {
  const { k, shown, viewsOf, cardW, planBlock, drawingH, bandH, perPage, pages, bands: all } = plan(data, options);
  const page = Math.max(0, options.page ?? 0);
  const convention = options.convention ?? 'handle';
  const bands = all.slice(page * perPage, (page + 1) * perPage);
  const prims: SchedulePrim[] = [];
  const cells: ScheduleCell[] = [];
  const regions: ViewRegion[] = [];
  const tableRows = rows(data, labels);

  // Inset like the paged tables' titles: the viewport's frame is drawn on x = 0 and would cover the first letter.
  prims.push({ kind: 'text', x: PAD, y: 6, text: pageTitle(labels.title, page, pages, options.continued), size: 5, anchor: 'start', bold: true });
  let top = TITLE_H, width = LABEL_W;
  for (const cards of bands) {
    const w = LABEL_W + cards.reduce((s, e) => s + cardW(e), 0);
    width = Math.max(width, w);
    const yRows = top + MARK_ROW + drawingH;
    // Frame, label column, row lines.
    prims.push({ kind: 'path', pts: [{ x: 0, y: top }, { x: w, y: top }, { x: w, y: top + bandH }, { x: 0, y: top + bandH }], closed: true, w: PEN.frame });
    prims.push({ kind: 'line', x1: LABEL_W, y1: top, x2: LABEL_W, y2: top + bandH, w: PEN.frame });
    prims.push({ kind: 'line', x1: 0, y1: top + MARK_ROW, x2: w, y2: top + MARK_ROW, w: PEN.grid });
    prims.push({ kind: 'text', x: 2, y: top + 6.5, text: labels.mark, size: TEXT, anchor: 'start', bold: true });
    tableRows.forEach((row, i) => {
      const y = yRows + i * ROW;
      prims.push({ kind: 'line', x1: 0, y1: y, x2: w, y2: y, w: i === 0 ? PEN.frame : PEN.grid });
      // A row the user named is fitted to the label column like its cells are to theirs (the title block's measure, #220).
      const label = row.text ? fitText({ size: TEXT, fit: LABEL_W - 4, bold: row.strong }, row.label) : { size: TEXT, text: row.label };
      prims.push({ kind: 'text', x: 2, y: y + 4.2, text: label.text, size: label.size, anchor: 'start', bold: row.strong });
    });
    let x = LABEL_W;
    for (const e of cards) {
      const cw = cardW(e);
      const cx = x + cw / 2;
      prims.push({ kind: 'line', x1: x + cw, y1: top, x2: x + cw, y2: top + bandH, w: PEN.grid });
      const mark = fitText({ size: 4, fit: cw - 3, bold: true }, markCell(e, data.overrides, groupsOf(data)));
      prims.push({ kind: 'text', x: cx, y: top + 7, text: mark.text, size: mark.size, anchor: 'middle', bold: true });
      // The mark is typed over from the sheet like the rows below it (#636): the header cell is pickable, under the type's identity.
      cells.push({ x, y: top, w: cw, h: MARK_ROW, guid: typeIdentityOf(e), column: MARK_ID, ...(joineryOverrideOf(data.overrides, e, MARK_ID, groupsOf(data)) ? { overridden: true as const } : {}) });
      // The elevation, bottom on a baseline that leaves room for the width dimension (and the plan under it).
      const base = shown.elevation ? top + MARK_ROW + drawingH - 7 - planBlock : top + MARK_ROW - 8;
      const v = viewsOf(e);
      // Views draw to their own extent, centred over the card less the section beside them.
      const w = v?.width ?? e.width, h = v?.height ?? e.height;
      const fx = v ? cx - sectionRoom(v, k) / 2 : cx;
      const x0 = fx - (w * k) / 2, x1 = fx + (w * k) / 2;
      if (v) {
        // The plan is the plan view; the front, the section beside it and the opening symbol are the elevation.
        prims.push(...viewPrims(v, e.spec, { fx, base }, k, convention).filter((p) => (p.kind !== 'path' && p.kind !== 'text') || (p.view === undefined && p.kind === 'text') || (p.view === 'plan' ? shown.plan : shown.elevation)));
        regions.push(...viewRegions(v, e.spec, { fx, base }, k).filter((r) => (r.view === 'plan' ? shown.plan : shown.elevation)));
      } else if (shown.elevation && e.spec) {
        const strokes = elevationSymbol(e.spec, { hardware: true, convention });
        const b = strokeBounds(strokes);
        const ox = cx - ((b.min.x + b.max.x) / 2) * k;
        for (const s of strokes) {
          prims.push({ kind: 'path', pts: s.pts.map((p) => ({ x: ox + p.x * k, y: base - p.y * k })), closed: s.closed, w: PEN.drawing[s.weight], dashed: s.dashed });
        }
      } else if (shown.elevation) {
        // The generated symbol is an elevation: with it off, a type without views draws nothing.
        prims.push({ kind: 'path', pts: [{ x: x0, y: base }, { x: x1, y: base }, { x: x1, y: base - e.height * k }, { x: x0, y: base - e.height * k }], closed: true, w: PEN.drawing.outline });
      }
      if (shown.elevation) {
        dimension(prims, { x: x0, y: base + 4.5 }, { x: x1, y: base + 4.5 }, String(Math.round(e.width * 1000)));
        dimension(prims, { x: x0 - 4, y: base }, { x: x0 - 4, y: base - h * k }, String(Math.round(e.height * 1000)));
      }
      tableRows.forEach((row, i) => {
        const value = row.value(e);
        // A cell the model states about the type can be picked on the sheet to type another text over it (#446).
        if (row.id && isOverridableRow(row.id)) cells.push({ x, y: yRows + i * ROW, w: cw, h: ROW, guid: typeIdentityOf(e), column: row.id, ...(joineryOverrideOf(data.overrides, e, row.id, groupsOf(data)) ? { overridden: true as const } : {}) });
        if (row.text) {
          // Typed text: shrunk to fit its card down to the smallest caption height, cut with an ellipsis only beyond that; never wider than the card.
          if (value) { const fitted = fitText({ size: TEXT, fit: cw - 3 }, value); prims.push({ kind: 'text', x: cx, y: yRows + i * ROW + 4.2, text: fitted.text, size: fitted.size, anchor: 'middle' }); }
          return;
        }
        const size = value.length > cw / 1.6 ? Math.max(1.6, (cw - 2) / value.length * 1.7) : TEXT;
        prims.push({ kind: 'text', x: cx, y: yRows + i * ROW + 4.2, text: value, size, anchor: 'middle', bold: row.strong });
      });
      x += cw;
    }
    top += bandH + BAND_GAP;
  }
  return { width, height: top - BAND_GAP, prims, pages, cells, ...(regions.length ? { regions } : {}) };
}

export interface JoineryExportLabels extends ScheduleLabels {
  widthMm: string;
  heightMm: string;
  /** The worksheet of the types and the one of every element. */
  types: string;
  elements: string;
  number: string;
  level: string;
  globalId: string;
}

/**
 * The schedule as the tables of its CSV and XLSX: the Types table, one line per type with the rows the sheet prints (in the order of the
 * content choice, the sort and the numbering of `data`, the text rows) as columns, figures as numbers, and under it the per-column totals
 * the sheet does not print; and, in the workbook only, the Elements sheet: every door and window with its number within its type, its level and its GlobalId.
 */
export function joineryExport(data: ScheduleData, labels: JoineryExportLabels): { title: string; tables: ExportTable[] } {
  const specs = rows(data, labels);
  const columns = specs.flatMap((s) => (s.heads ?? [s.label]).map((head) => ({ head, spec: s })));
  const body = data.entries.map((e): ExportCell[] => [markCell(e, data.overrides, groupsOf(data)), ...specs.flatMap((s) => (s.raw ? s.raw(e) : [s.value(e)]))]);
  const at = (pick: (s: TableRowSpec) => boolean | undefined) => columns.flatMap((c, i) => (pick(c.spec) ? [i + 1] : []));
  const sums = at((s) => s.sum);
  const total = sums.length ? [[labels.total, ...columns.map((_, i) => (sums.includes(i + 1) ? body.reduce((n, r) => n + (typeof r[i + 1] === 'number' ? (r[i + 1] as number) : 0), 0) : null))]] : [];
  return {
    title: labels.title,
    tables: [
      { name: labels.types, header: [labels.mark, ...columns.map((c) => c.head)], rows: body, numeric: at((s) => s.num), footer: total },
      {
        name: labels.elements, workbookOnly: true, numeric: [3, 4],
        header: [labels.number, labels.mark, labels.name, labels.widthMm, labels.heightMm, labels.level, labels.globalId],
        rows: data.entries.flatMap((e) => e.occurrences.map((o): ExportCell[] => [occurrenceMark(e, o), occurrenceMarkFor(e, o, data.overrides, groupsOf(data)) || e.mark, joineryCellText(data.overrides, e, 'name', e.name, groupsOf(data)), mm(e.width), mm(e.height), o.level, o.globalId])),
      },
    ],
  };
}
