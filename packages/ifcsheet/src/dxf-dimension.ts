/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The records a DXF R2000 needs for a real DIMENSION entity (the DXF audit of 2026-12-18, item 5: dimensions were loose lines and text):
 * a DIMSTYLE whose sizes are the drawn ones in the file's units, an anonymous block (`*D`) holding the dimension as it is drawn, and the
 * DIMENSION that points at both. A CAD program shows the block until the dimension is edited, then redraws it from the style, so the
 * style carries the same text height, ticks, gaps and number format: what it redraws is what was printed.
 */

const fmt = (v: number) => (Number.isFinite(v) ? Number(v.toFixed(6)).toString() : '0');

type P = { x: number; y: number };

/** How a dimension is drawn, in the file's units: what its DIMSTYLE says. */
export interface DimStyleSpec {
  textHeight: number;
  /** The tick's or arrow's size. */
  arrowSize: number;
  /** An oblique tick (DIMTSZ) instead of an arrow head. */
  tick: boolean;
  /** Gap between the object and an extension line (DIMEXO), and how far it runs past the dimension line (DIMEXE). */
  extGap: number;
  extOver: number;
  /** The figure above the line (DIMTAD 1) or centred on it. */
  above: boolean;
  /** Measured length times this is the figure (DIMLFAC); decimals (DIMDEC) and the decimal sign (DIMDSEP). */
  factor: number;
  decimals: number;
  comma: boolean;
}

/** A DIMSTYLE table record (handle code 105, as the table's records are keyed). */
/** `textStyle`: the handle of the STYLE its figure is set in (DIMTXSTY, 340); absent: the file's Standard. */
export function dimStyleRecord(name: string, handle: string, s: DimStyleSpec, textStyle?: string): string[] {
  return ['0', 'DIMSTYLE', '105', handle, '330', '4', '100', 'AcDbSymbolTableRecord', '100', 'AcDbDimStyleTableRecord', '2', name, '70', '0',
    '3', '', '4', '', '40', '1', '41', fmt(s.arrowSize), '42', fmt(s.extGap), '43', '0', '44', fmt(s.extOver), '46', '0', '47', '0', '48', '0',
    '140', fmt(s.textHeight), '141', '0', '142', fmt(s.tick ? s.arrowSize / 2 : 0), '143', '1', '144', fmt(s.factor), '145', '0', '146', '1', '147', fmt(s.textHeight / 4), '148', '0',
    '71', '0', '72', '0', '73', '0', '74', '0', '75', '0', '76', '0', '77', s.above ? '1' : '0', '78', '0', '79', '0',
    '170', '0', '171', '2', '172', '1', '173', '0', '174', '0', '175', '0', '176', '0', '177', '0', '178', '0', '179', '0',
    '271', String(s.decimals), '272', String(s.decimals), '273', '2', '274', '2', '275', '0', '276', '0', '277', '2', '278', s.comma ? '44' : '46',
    '279', '0', '280', '0', '281', '0', '282', '0', '283', '1', '284', '0', '285', '0', '286', '0', '288', '0', '289', '3', ...(textStyle ? ['340', textStyle] : []), '371', '-2', '372', '-2'];
}

/** A key that names one style: dimensions drawn alike share it. */
export const dimStyleKey = (s: DimStyleSpec): string => [s.textHeight, s.arrowSize, s.tick ? 1 : 0, s.extGap, s.extOver, s.above ? 1 : 0, s.factor, s.decimals, s.comma ? 1 : 0].map(fmt).join('|');

/** A block's table record, and the block itself around its entities (`70` 1: anonymous, as a dimension's `*D` block is). */
export function blockRecord(name: string, handle: string): string[] {
  return ['0', 'BLOCK_RECORD', '5', handle, '330', '9', '100', 'AcDbSymbolTableRecord', '100', 'AcDbBlockTableRecord', '2', name];
}
/** A block's BLOCK, its entities and ENDBLK; `fields` when it defines attributes (flag 2). */
export function blockBody(name: string, record: string, begin: string, end: string, entities: readonly string[], anonymous: boolean, fields = false): string[] {
  return ['0', 'BLOCK', '5', begin, '330', record, '100', 'AcDbEntity', '8', '0', '100', 'AcDbBlockBegin', '2', name, '70', String((anonymous ? 1 : 0) | (fields ? 2 : 0)),
    '10', '0', '20', '0', '30', '0', '3', name, '1', '', ...entities, '0', 'ENDBLK', '5', end, '330', record, '100', 'AcDbEntity', '8', '0', '100', 'AcDbBlockEnd'];
}

/** A linear dimension's points in the file: the two it measures, the ends of its dimension line, and where its figure stands. */
export interface DimensionPoints {
  a: P;
  b: P;
  /** The dimension line's ends: `from` against `a`, `to` against `b`. */
  from: P;
  to: P;
  text: P;
  /** Measured along its own line (an aligned dimension) or the line's fixed direction (a horizontal or vertical one). */
  aligned: boolean;
}

/** What a CAD program measures: the distance from `a` to `b` along the dimension line. */
export function measuredOf(p: DimensionPoints): number {
  const len = Math.hypot(p.to.x - p.from.x, p.to.y - p.from.y);
  return len > 0 ? Math.abs(((p.b.x - p.a.x) * (p.to.x - p.from.x) + (p.b.y - p.a.y) * (p.to.y - p.from.y)) / len) : 0;
}

/** The DIMENSION entity's own codes after its common head: the block it shows, its style, its points, and the figure when it is not the measured one. */
export function dimensionCodes(p: DimensionPoints, block: string, style: string, override: string | null): string[] {
  const deg = (Math.atan2(p.to.y - p.from.y, p.to.x - p.from.x) * 180) / Math.PI;
  const measured = measuredOf(p);
  // 32: the block is this dimension's alone; 128: its figure stands where it was drawn, not where the style would put it.
  const type = (p.aligned ? 1 : 0) | 32 | 128;
  return ['100', 'AcDbDimension', '2', block, '10', fmt(p.to.x), '20', fmt(p.to.y), '30', '0', '11', fmt(p.text.x), '21', fmt(p.text.y), '31', '0',
    '70', String(type), '1', override ?? '', '42', fmt(measured), '3', style,
    '100', 'AcDbAlignedDimension', '13', fmt(p.a.x), '23', fmt(p.a.y), '33', '0', '14', fmt(p.b.x), '24', fmt(p.b.y), '34', '0',
    // The line's angle on an aligned one too: ezdxf measures an aligned dimension along code 50, and reads 0 (horizontal) without it.
    '50', fmt(deg), ...(p.aligned ? [] : ['100', 'AcDbRotatedDimension'])];
}

/**
 * How the figure `label` reads as a number style: the factor from `measured` (file units) to it, its decimals and its decimal sign. Null
 * when it is not a plain number a style can write (a text the person typed, a unit sign), or the style would not write it the same:
 * the DIMENSION then carries the figure as its text.
 */
export function figureStyle(label: string, measured: number): { factor: number; decimals: number; comma: boolean } | null {
  const m = /^(\d+)(?:([.,])(\d+))?$/.exec(label.trim());
  if (!m || !(measured > 0)) return null;
  const decimals = m[3]?.length ?? 0;
  const value = Number(`${m[1]}.${m[3] ?? '0'}`);
  if (!(value > 0)) return null;
  const factor = Number((value / measured).toPrecision(6));
  const written = (measured * factor).toFixed(decimals);
  return written === `${m[1]}${m[3] ? `.${m[3]}` : ''}` ? { factor, decimals, comma: m[2] === ',' } : null;
}
