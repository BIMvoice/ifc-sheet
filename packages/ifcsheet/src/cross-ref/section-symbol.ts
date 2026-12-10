/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The symbol a section line leaves on its plan: the cut line, a view arrow at each end pointing at the side the section looks
 * toward, and the section's name beside each stem. Plain drafted shapes, so the symbol prints, selects, moves and undoes like any
 * other drawing in the app, and is derived the same way for a section the set proposed (`section-lines.ts`). The one place the
 * symbol is made: the app's SECTION command and the engine's derived marks both call it.
 */

import type { AnnotationShape, DraftShape, Pt } from '../draft-types.js';
import type { MarkStyle } from '../graphic-standard.js';
import { CIRCLE_POLE, CIRCLE_R, FLAG_PAD, FLAG_POINT, FLAG_POLE, TRIANGLE_HALF_BASE, TRIANGLE_LEN, sectionNormal } from './section-geometry.js';

/** Stem length in text heights. */
const STEM = 4;
/** Arrowhead barb length (text heights) and its half-angle off the stem. */
const BARB = 0.8;
const BARB_HALF_ANGLE = Math.PI / 7;

/** How a text's box is measured: the app's browser font, or the engine's table (`textBoxIn`). */
export type TextBoxOf = (p: Pt, text: string, height: number, rotation: number) => Pt[];

const solidTriangle = (pts: Pt[]): AnnotationShape => ({ type: 'hatch', loops: [pts], pattern: 'SOLID', scale: 1, angle: 0 });

/**
 * The symbol of a section: the cut line a-b, then a pole at each end toward the side the section looks, ending in a
 * head. The first two lines are always the cut line and the first pole (`placementOf` reads them), whatever the head.
 * Heads (`MarkStyle`): "arrow" two barbs; "circle" a circle holding the letter with a filled triangle on its far side;
 * "flag" a box holding the letter whose far edge comes to a point.
 */
export function sectionSymbolShapes(a: Pt, b: Pt, side: Pt, name: string, height: number, style: MarkStyle, textBox: TextBoxOf): (DraftShape | AnnotationShape)[] {
  const normal = sectionNormal(a, b, side);
  if (!normal) return [];
  const { x: nx, y: ny } = normal;
  const along = { x: -ny, y: nx };
  // The name's box centred on the head's centre: a text's anchor is a corner of its box.
  const box = textBox({ x: 0, y: 0 }, name, height, 0);
  const halfW = box[1]!.x / 2;
  const halfH = box[3]!.y / 2;
  const halfN = Math.abs(nx) * Math.abs(halfW) + Math.abs(ny) * Math.abs(halfH);
  const halfT = Math.abs(along.x) * Math.abs(halfW) + Math.abs(along.y) * Math.abs(halfH);
  const at = (p: Pt, n: number, t = 0): Pt => ({ x: p.x + nx * n + along.x * t, y: p.y + ny * n + along.y * t });
  const letter = (c: Pt): AnnotationShape => ({ type: 'text', p: { x: c.x - halfW, y: c.y - halfH }, text: name, height, rotation: 0 });
  const poleLength = style === 'circle' ? CIRCLE_POLE * height : style === 'flag' ? FLAG_POLE * height : STEM * height;
  const out: (DraftShape | AnnotationShape)[] = [{ type: 'line', a, b }, { type: 'line', a, b: at(a, poleLength) }, { type: 'line', a: b, b: at(b, poleLength) }];
  const ends = [a, b];
  if (style === 'circle') {
    const r = CIRCLE_R * height;
    // The pole ends at the circle; the triangle's base lies on the circle's far side, its point the way the section looks.
    const heads = ends.map((p) => {
      const c = at(p, poleLength + r);
      const w = TRIANGLE_HALF_BASE * r;
      const foot = Math.sqrt(r * r - w * w);
      return [{ type: 'circle' as const, c, r }, solidTriangle([at(c, foot, -w), at(c, foot, w), at(c, r + TRIANGLE_LEN * height)]), letter(c)];
    });
    return [...out, ...heads.flat()];
  }
  if (style === 'flag') {
    const depth = 2 * halfN + 2 * FLAG_PAD * height;
    const width = 2 * halfT + 2 * FLAG_PAD * height;
    const heads = ends.map((p) => {
      const c = at(p, poleLength + depth / 2);
      const pts = [at(c, -depth / 2, -width / 2), at(c, -depth / 2, width / 2), at(c, depth / 2, width / 2), at(c, depth / 2 + FLAG_POINT * height), at(c, depth / 2, -width / 2)];
      return [{ type: 'polyline' as const, pts, closed: true }, letter(c)];
    });
    return [...out, ...heads.flat()];
  }
  const tip = (p: Pt): Pt => at(p, poleLength);
  // The name sits clear of the arrowhead, its box centred on the stem's line.
  const clear = halfN + height * 0.4;
  // Two barbs sweeping back from the tip toward the cut line close the stem into an arrow.
  const barbs = (p: Pt): DraftShape[] => {
    const t = tip(p);
    const r = BARB * height;
    const c = Math.cos(BARB_HALF_ANGLE);
    const s = Math.sin(BARB_HALF_ANGLE);
    // The stem direction reversed (-n), turned by +/- the half angle.
    return [1, -1].map((k) => ({
      type: 'line' as const,
      a: t,
      b: { x: t.x + r * (-nx * c - k * -ny * s), y: t.y + r * (-ny * c + k * -nx * s) },
    }));
  };
  return [...out, ...barbs(a), ...barbs(b), letter(at(tip(a), clear)), letter(at(tip(b), clear))];
}
