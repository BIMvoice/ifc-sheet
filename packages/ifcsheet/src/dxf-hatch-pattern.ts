/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A hatch pattern as the pattern data of a DXF HATCH (`DxfR2000.patternHatch`): the sheet's line families (`hatch-pattern.ts`: an angle,
 * an origin, the step to the next line along and across it, dashes) written where and as large as the sheet draws them, so a cut face
 * hatched with its material's pattern is one HATCH a CAD user edits, not thousands of lines.
 *
 * A pattern is laid out in a frame of its own (a material's hatch in its drawing's, from the drawing's origin, a unit of the pattern so
 * many metres) which the sheet moves, scales and may mirror onto the paper, and a working file takes back to the model. `PatternAxes`
 * says where that frame lands in the file, and `patternFrame` reads the move, the size, the turn and the mirror out of it; the engine's
 * `sheetGraphicToDxf` and the app's `svgToDxf` both give the axes, so they write the same pattern data.
 *
 * DXF pattern data is written as drawn: each line's angle (53), base point (43, 44) and offset to the next line (45, 46, in the file's
 * axes, not along and across the line as a `.pat` file has it) and its dashes (79, then 49 each) already carry the scale and the angle.
 * Codes 41 and 52 repeat the scale and angle for the program's hatch dialog.
 */

import type { HatchPattern } from './hatch-pattern.js';

type P = { x: number; y: number };

/** Where a pattern's frame lands in the file: its origin, and the ends of one pattern unit along its x and along its y. */
export interface PatternAxes { o: P; x: P; y: P }

/** A pattern's frame in the file: where its origin is, file units per pattern unit, its turn (degrees counter-clockwise), and whether it is mirrored. */
export interface PatternFrame { origin: P; unit: number; angleDeg: number; mirrored: boolean }

/** A cut face (or any region) of a sheet hatched with a pattern, on the paper: what a DXF writes as one HATCH. */
export interface SheetPattern {
  pattern: HatchPattern;
  /** The outer boundary and any holes, paper millimetres, clipped to the viewport; a loop does not repeat its first point. */
  loops: P[][];
  /** The pattern's frame on the paper. */
  axes: PatternAxes;
}

/** The axes of a pattern laid out in a drawing, `unit` drawing units per pattern unit from the drawing's origin, through the drawing's way onto the paper. */
export const patternAxes = (at: (p: P) => P, unit: number): PatternAxes => ({ o: at({ x: 0, y: 0 }), x: at({ x: unit, y: 0 }), y: at({ x: 0, y: unit }) });

/**
 * The frame `at` gives: a plain size (file units per pattern unit, from the file's origin, `mirrored` when the file's y runs against the
 * pattern's), or the axes of the pattern in the file. Null when it has no size.
 */
export function patternFrame(at: number | PatternAxes, mirrored = false): PatternFrame | null {
  if (typeof at === 'number') return at > 0 && Number.isFinite(at) ? { origin: { x: 0, y: 0 }, unit: at, angleDeg: 0, mirrored } : null;
  const ex = { x: at.x.x - at.o.x, y: at.x.y - at.o.y }, ey = { x: at.y.x - at.o.x, y: at.y.y - at.o.y };
  const unit = Math.hypot(ex.x, ex.y);
  if (!(unit > 0) || ![at.o.x, at.o.y, unit, ey.x, ey.y].every(Number.isFinite)) return null;
  return { origin: { ...at.o }, unit, angleDeg: (Math.atan2(ex.y, ex.x) * 180) / Math.PI, mirrored: ex.x * ey.y - ex.y * ey.x < 0 };
}

/** Six decimals: a pattern in a file of metres has dashes of a few millimetres, which four would round by a tenth. */
const fmt = (v: number): string => (Number.isFinite(v) ? Number(v.toFixed(6)).toString() : '0');

/**
 * The pattern part of a HATCH, after its boundary paths: style normal (75), pattern type custom (76: the definition is the file's own,
 * not a program's), the pattern's angle (52) and scale (41), not double (77), then the line count (78) and each line.
 */
export function patternCodes(pattern: HatchPattern, frame: PatternFrame): string[] {
  const sign = frame.mirrored ? -1 : 1;
  const turn = (frame.angleDeg * Math.PI) / 180, cos = Math.cos(turn), sin = Math.sin(turn);
  const out = ['75', '0', '76', '2', '52', fmt(frame.angleDeg), '41', fmt(frame.unit), '77', '0', '78', String(pattern.families.length)];
  for (const f of pattern.families) {
    // The line's angle in the file: mirrored it turns the other way, then the frame's own turn.
    const angle = sign * f.angleDeg + frame.angleDeg;
    const a = (angle * Math.PI) / 180;
    // A `.pat` file gives the step to the next line along and across the line; DXF wants it in the file's axes (#516).
    const dx = f.deltaX * frame.unit, dy = sign * f.deltaY * frame.unit;
    const ox = f.origin.x * frame.unit, oy = sign * f.origin.y * frame.unit;
    out.push('53', fmt(angle), '43', fmt(frame.origin.x + ox * cos - oy * sin), '44', fmt(frame.origin.y + ox * sin + oy * cos),
      '45', fmt(dx * Math.cos(a) - dy * Math.sin(a)), '46', fmt(dx * Math.sin(a) + dy * Math.cos(a)), '79', String(f.dashes.length));
    // Dashes: positive drawn, negative a gap, zero a dot, in file units.
    for (const d of f.dashes) out.push('49', fmt(d * frame.unit));
  }
  return out;
}
