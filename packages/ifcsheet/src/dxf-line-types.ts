/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { dashOf, type LineType } from './draft-look.js';

const LTYPE_TABLE = '2';
/** A number as the writer prints one (`dxf-r2000.ts`): four decimals, no trailing zeros. */
const fmt = (v: number) => (Number.isFinite(v) ? Number(v.toFixed(4)).toString() : '0');

/** The DXF names of the built-in line types (the drafting kit's). */
export const LINE_TYPE_NAME: Record<LineType, string> = { continuous: 'Continuous', dashed: 'DASHED', dotted: 'DOT', dashdot: 'DASHDOT' };

/** The LTYPE records of the built-in dashed line types and a project's own, their dashes `scale` times their paper mm, each with a handle from `next`. */
export function lineTypeRecords(next: () => string, scale: number, custom: Iterable<{ name: string; display: string; dash: readonly number[] }>): string[] {
  const out: string[] = [];
  for (const type of ['dashed', 'dotted', 'dashdot'] as const) {
    // Dashes positive, gaps negative, in drawing units.
    const dashes = dashOf(type).map((d, i) => (i % 2 === 0 ? d : -d) * scale);
    out.push('0', 'LTYPE', '5', next(), '330', LTYPE_TABLE, '100', 'AcDbSymbolTableRecord', '100', 'AcDbLinetypeTableRecord',
      '2', LINE_TYPE_NAME[type], '70', '0', '3', type, '72', '65', '73', String(dashes.length), '40', fmt(dashes.reduce((s, d) => s + Math.abs(d), 0)));
    for (const d of dashes) out.push('49', fmt(d), '74', '0');
  }
  for (const { name, display, dash } of custom) {
    const dashes = dash.map((d, i) => (i % 2 === 0 ? d : -d) * scale);
    out.push('0', 'LTYPE', '5', next(), '330', LTYPE_TABLE, '100', 'AcDbSymbolTableRecord', '100', 'AcDbLinetypeTableRecord',
      '2', name, '70', '0', '3', display, '72', '65', '73', String(dashes.length), '40', fmt(dashes.reduce((s, d) => s + Math.abs(d), 0)));
    for (const d of dashes) out.push('49', fmt(d), '74', '0');
  }
  return out;
}
