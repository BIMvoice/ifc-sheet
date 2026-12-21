/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The parts of each whole linear dimension on a sheet (`SheetStroke.dimension`): its lines, its ticks and its figure, which the DXF
 * writes as one DIMENSION entity and its block (`DxfR2000.dimension`) instead of loose lines and text. The layout pushes a dimension's
 * strokes one after the other and its figure after them, all with the dimension's `ref`, so a view placed twice keeps its two apart.
 */

import type { SheetText } from './sheet-graphic.js';
import type { SheetStroke } from './sheet-stroke.js';

export interface DimensionGroup {
  /** The stroke of the dimension's lines, which carries `dimension`. */
  line: SheetStroke & { dimension: NonNullable<SheetStroke['dimension']> };
  /** Its lines and ticks, in the order drawn. */
  strokes: SheetStroke[];
  figure: SheetText;
}

/** The dimensions to write whole, by their line stroke, and every stroke and text they take (not to be written loose). */
export function dimensionGroups(strokes: readonly SheetStroke[], texts: readonly SheetText[]): { byLine: Map<SheetStroke, DimensionGroup>; taken: Set<SheetStroke | SheetText> } {
  const open = new Map<string, { line: DimensionGroup['line']; strokes: SheetStroke[] }[]>();
  let current: { entity: string; strokes: SheetStroke[] } | null = null;
  for (const s of strokes) {
    const entity = s.ref?.entity;
    if (s.dimension && entity !== undefined) {
      const group = { line: s as DimensionGroup['line'], strokes: [s] };
      open.set(entity, [...(open.get(entity) ?? []), group]);
      current = { entity, strokes: group.strokes };
    } else if (current && entity === current.entity && s.ref?.part === 'tick') current.strokes.push(s);
    else current = null;
  }
  const byLine = new Map<SheetStroke, DimensionGroup>();
  const taken = new Set<SheetStroke | SheetText>();
  const used = new Map<string, number>();
  for (const t of texts) {
    const entity = t.ref?.entity;
    if (entity === undefined || t.ref?.part !== 'figure') continue;
    const n = used.get(entity) ?? 0;
    const group = open.get(entity)?.[n];
    if (!group) continue;
    used.set(entity, n + 1);
    byLine.set(group.line, { ...group, figure: t });
    for (const s of group.strokes) taken.add(s);
    taken.add(t);
  }
  return { byLine, taken };
}
