/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Reading a path's `d` and a polyline's `points` for the PDF's line work (`pdf-direct.ts`), the way svg2pdf 2.9 and
 * its path reader (`svgpath`) read them, a segment at a time and without a list of them: each number is the one
 * svg2pdf would hand jsPDF.
 */

/** Where a walked path goes: the page's content, a point or an operator at a time. */
export interface Sink { point(x: number, y: number, op: 'm' | 'l'): void; push(line: string): void }

/** Every number in a text, as svg2pdf's `parseFloats` finds them. */
export function floats(text: string): number[] {
  const out: number[] = [];
  const re = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g;
  for (let m = re.exec(text); m; m = re.exec(text)) out.push(parseFloat(m[0]));
  return out;
}

const isDigit = (c: number) => c >= 48 && c <= 57;
const isSpace = (c: number) => c === 0x20 || c === 0x09 || c === 0x0a || c === 0x0d || c === 0x0b || c === 0x0c;

/** Where the number starting at `start` ends, by the grammar of svg2pdf's path reader (`svgpath`); -1 when it refuses it. */
function numberEnd(d: string, start: number): number {
  const max = d.length;
  let i = start;
  if (i >= max) return -1;
  const at = () => (i < max ? d.charCodeAt(i) : 0);
  let ch = at();
  if (ch === 43 || ch === 45) { i++; ch = at(); }
  if (!isDigit(ch) && ch !== 46) return -1;
  let whole = false;
  let decimal = false;
  let dot = false;
  if (ch !== 46) {
    const zeroFirst = ch === 48;
    i++;
    ch = at();
    if (zeroFirst && isDigit(ch)) return -1;
    while (isDigit(at())) { i++; whole = true; }
    ch = at();
  }
  if (ch === 46) {
    dot = true;
    i++;
    while (isDigit(at())) { i++; decimal = true; }
    ch = at();
  }
  if (ch === 101 || ch === 69) {
    if (dot && !whole && !decimal) return -1;
    i++;
    ch = at();
    if (ch === 43 || ch === 45) i++;
    if (!isDigit(at())) return -1;
    while (isDigit(at())) i++;
  }
  return i;
}

const M = 77, L = 76, H = 72, V = 86, Z = 90;

/**
 * Walk a path's `d`, writing each segment to `to` as svg2pdf's path does (`m`, `l`, `h`). Returns how many segments it
 * holds, or -1 when it is not absolute straight segments in the form svg2pdf's reader takes whole. With `to` null it
 * only checks, so a path is never half written.
 */
export function walkPath(d: string, to: Sink | null): number {
  const max = d.length;
  let i = 0;
  let count = 0;
  let px = 0;
  let py = 0;
  const skip = () => { while (i < max && isSpace(d.charCodeAt(i))) i++; };
  const pair = [0, 0];
  skip();
  while (i < max) {
    let cmd = d.charCodeAt(i);
    if (count === 0 && cmd !== M) return -1;
    i++;
    skip();
    if (cmd === Z) {
      to?.push('h');
      count++;
      continue;
    }
    if (cmd !== M && cmd !== L && cmd !== H && cmd !== V) return -1;
    const need = cmd === H || cmd === V ? 1 : 2;
    for (;;) {
      let comma = false;
      for (let k = 0; k < need; k++) {
        const end = numberEnd(d, i);
        if (end < 0) return -1;
        // As the reader does: `-0` is written `0`.
        pair[k] = parseFloat(d.slice(i, end)) + 0;
        if (Number.isNaN(pair[k])) return -1;
        i = end;
        skip();
        comma = false;
        if (i < max && d.charCodeAt(i) === 44) { i++; skip(); comma = true; }
      }
      if (cmd === H) px = pair[0];
      else if (cmd === V) py = pair[0];
      else { px = pair[0]; py = pair[1]; }
      to?.point(px, py, cmd === M ? 'm' : 'l');
      count++;
      // After its first pair a move's further pairs are lines.
      if (cmd === M) cmd = L;
      if (comma) continue;
      if (i >= max) break;
      const next = d.charCodeAt(i);
      if (!isDigit(next) && next !== 43 && next !== 45 && next !== 46) break;
    }
  }
  return count;
}

/** A polyline's or polygon's `points` written as svg2pdf's does: pairs of the numbers found, an odd last one dropped. */
export function walkPoints(points: string, closed: boolean, to: Sink): void {
  const re = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g;
  let x: number | undefined;
  let count = 0;
  for (let m = re.exec(points); m; m = re.exec(points)) {
    const v = parseFloat(m[0]);
    if (x === undefined) x = v;
    else {
      to.point(x, v, count === 0 ? 'm' : 'l');
      count++;
      x = undefined;
    }
  }
  if (count > 0 && closed) to.push('h');
}
