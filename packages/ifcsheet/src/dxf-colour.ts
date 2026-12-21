/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** A DXF's pens: line weights, the nearest ACI colour and the true colour of a CSS colour. */

/** DXF line weights, 1/100 mm. */
const WEIGHTS = [0, 5, 9, 13, 15, 18, 20, 25, 30, 35, 40, 50, 53, 60, 70, 80, 90, 100, 106, 120, 140, 158, 200, 211];

/** A pen width in mm as the nearest DXF line weight. */
export function dxfLineWeight(mm: number): number {
  const v = Math.round(mm * 100);
  return WEIGHTS.reduce((best, w) => (Math.abs(w - v) < Math.abs(best - v) ? w : best), 25);
}

const ACI: [number, [number, number, number]][] = [
  [1, [255, 0, 0]], [2, [255, 255, 0]], [3, [0, 255, 0]], [4, [0, 255, 255]], [5, [0, 0, 255]],
  [6, [255, 0, 255]], [7, [0, 0, 0]], [8, [128, 128, 128]], [9, [192, 192, 192]],
];

export function rgbOf(css: string): [number, number, number] {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(css);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
  const h = /^#([0-9a-f]{6})$/i.exec(css.trim());
  if (h) {
    const n = parseInt(h[1], 16);
    return [n >> 16, (n >> 8) & 255, n & 255];
  }
  return [0, 0, 0];
}

/** The nearest ACI colour (black and white both 7, "foreground"). */
export function aciOf(css: string): number {
  const c = rgbOf(css);
  let best = 7, bestD = Infinity;
  for (const [index, [r, g, b]] of ACI) {
    const d = (c[0] - r) ** 2 + (c[1] - g) ** 2 + (c[2] - b) ** 2;
    if (d < bestD) { best = index; bestD = d; }
  }
  return best;
}

export const trueColor = (css: string) => {
  const [r, g, b] = rgbOf(css);
  return (r << 16) | (g << 8) | b;
};
