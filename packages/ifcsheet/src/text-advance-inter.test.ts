/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** #978: the advances the line breaker measures by are Inter's own, read again off the font files the PDF embeds. */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { INTER_BOLD, INTER_CHARS, INTER_REGULAR, INTER_UNITS } from './text-advance-inter.js';

/** The advance of a character in a TrueType file, in its font units: through `cmap` (format 4 or 12) to the glyph, then `hmtx`. */
function advancesOf(file: string): { units: number; of: (c: string) => number | null } {
  const b = readFileSync(fileURLToPath(new URL(`../fonts/${file}`, import.meta.url)));
  const table: Record<string, number> = {};
  for (let i = 0; i < b.readUInt16BE(4); i++) table[b.toString('ascii', 12 + 16 * i, 16 + 16 * i)] = b.readUInt32BE(20 + 16 * i);
  const metrics = b.readUInt16BE(table.hhea + 34);
  const subtables = Array.from({ length: b.readUInt16BE(table.cmap + 2) }, (_, i) => table.cmap + b.readUInt32BE(table.cmap + 8 + 8 * i));
  const f12 = subtables.find((o) => b.readUInt16BE(o) === 12);
  const f4 = subtables.find((o) => b.readUInt16BE(o) === 4);
  const glyph = (cp: number): number => {
    if (f12 !== undefined) {
      for (let i = 0; i < b.readUInt32BE(f12 + 12); i++) {
        const o = f12 + 16 + 12 * i;
        if (cp >= b.readUInt32BE(o) && cp <= b.readUInt32BE(o + 4)) return b.readUInt32BE(o + 8) + cp - b.readUInt32BE(o);
      }
      return 0;
    }
    if (f4 === undefined) throw new Error(`${file} has no Unicode cmap`);
    const segX2 = b.readUInt16BE(f4 + 6), ends = f4 + 14, starts = ends + segX2 + 2, deltas = starts + segX2, offsets = deltas + segX2;
    for (let i = 0; i < segX2 / 2; i++) {
      if (cp > b.readUInt16BE(ends + 2 * i)) continue;
      const start = b.readUInt16BE(starts + 2 * i), delta = b.readInt16BE(deltas + 2 * i), offset = b.readUInt16BE(offsets + 2 * i);
      if (cp < start) return 0;
      if (!offset) return (cp + delta) & 0xffff;
      const g = b.readUInt16BE(offsets + 2 * i + offset + 2 * (cp - start));
      return g ? (g + delta) & 0xffff : 0;
    }
    return 0;
  };
  return {
    units: b.readUInt16BE(table.head + 18),
    of: (c) => {
      const g = glyph(c.codePointAt(0) ?? 0);
      return g ? b.readUInt16BE(table.hmtx + 4 * Math.min(g, metrics - 1)) : null;
    },
  };
}

describe('the Inter advances', () => {
  for (const [file, table] of [['Inter-Regular.ttf', INTER_REGULAR], ['Inter-Bold.ttf', INTER_BOLD]] as const) {
    it(`are ${file}'s, character for character`, () => {
      const font = advancesOf(file);
      expect(font.units).toBe(INTER_UNITS);
      const chars = [...INTER_CHARS];
      expect(table).toHaveLength(chars.length);
      expect(chars.map((c) => font.of(c))).toEqual([...table]);
    });
  }
});
