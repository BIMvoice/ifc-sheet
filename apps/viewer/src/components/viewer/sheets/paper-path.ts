/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A pen's path on the paper (`viewport-pens.ts`), written with far less work than it was. A heavy elevation's pens hold some
 * 150,000 segments. Each end of each was a point object and two `toFixed(2)` calls, each a call out of the script into the engine
 * with a string made, then two joined strings; each segment was a string of its own, and all of them were joined at the end. Once a
 * large model's elevation had its lines merged (`pens-ahead.ts`), its sheet stood still for that. Here every number is written as
 * digits into one byte buffer, and a path is read out of it as one string.
 *
 * The text is the old text, byte for byte: a point is `drawingToScreen` of it, its x and its y each as `toFixed(2)` writes it, a
 * space between; a segment is `M`, its start, `L`, its end; a ring is `M`, its points with `L` between them, then `Z`. A number is
 * written here only where its hundredths cannot differ from `toFixed`'s (`fixed2`); any other is written by `toFixed` itself.
 *
 * One path is written at a time, start to end: the buffer is shared, so a path is never begun while another is being written.
 */

import { drawingToScreen, type SectionAxisName, type ViewTransform } from '@/drafting/frame';

type Pt = { readonly x: number; readonly y: number };

/**
 * Paper millimetres: a number this large or larger, or not a finite one, is written by `toFixed` itself. Below it a number's
 * hundredths are under 2^30, whole numbers a double holds exactly.
 */
const FAST_LIMIT = 1e7;
/**
 * How near to a half a number's hundredths may come before `toFixed` itself decides which way they round. A number times 100 is
 * off the true product by at most half a unit in its last place, under 2^-23 below `FAST_LIMIT`: farther from a half than this,
 * the hundredth nearest the true number is the one nearest the product, and that is the one `toFixed` writes.
 */
const TIE_MARGIN = 1e-6;
/** The most bytes `toFixed(2)` of a double writes, sign and exponent included (25 at most). */
const NUMBER_ROOM = 32;
/** A point: two numbers and the space between them. */
const POINT_ROOM = 2 * NUMBER_ROOM + 1;

const M = 0x4d, L = 0x4c, Z = 0x5a, SPACE = 0x20, DOT = 0x2e, MINUS = 0x2d, ZERO = 0x30;

/** The buffer a path is written into: kept for the next path while small, a heavy pen's given up once read. */
const START = 1 << 16;
const KEEP = 1 << 20;
let buf = new Uint8Array(START);
let len = 0;
const decoder = new TextDecoder();

/** At least `n` more bytes of room. */
function room(n: number): void {
  if (len + n <= buf.length) return;
  const grown = new Uint8Array(Math.max(buf.length * 2, len + n));
  grown.set(buf.subarray(0, len));
  buf = grown;
}

/** The path written so far, as text; the buffer is then empty. */
function text(): string {
  const out = decoder.decode(buf.subarray(0, len));
  len = 0;
  if (buf.length > KEEP) buf = new Uint8Array(START);
  return out;
}

/** `v.toFixed(2)`, written at the end of the path. Room for `NUMBER_ROOM` bytes is the caller's to make. */
function fixed2(v: number): void {
  // `toFixed` reads the sign first and rounds what is left: -0.001 is "-0.00", and -0, not below 0, is "0.00".
  const negative = v < 0;
  const a = negative ? -v : v;
  if (a < FAST_LIMIT) {
    const product = a * 100;
    const n = Math.round(product);
    // Exact: `n` is within a half of `product`, so the difference of the two is a double.
    if (0.5 - Math.abs(product - n) > TIE_MARGIN) {
      if (negative) buf[len++] = MINUS;
      const whole = Math.floor(n / 100);
      const cents = n - whole * 100;
      let digits = 1;
      for (let k = 10; k <= whole; k *= 10) digits++;
      let at = len + digits;
      let rest = whole;
      do {
        const next = Math.floor(rest / 10);
        buf[--at] = ZERO + (rest - next * 10);
        rest = next;
      } while (rest > 0);
      len += digits;
      buf[len++] = DOT;
      const tens = Math.floor(cents / 10);
      buf[len++] = ZERO + tens;
      buf[len++] = ZERO + (cents - tens * 10);
      return;
    }
  }
  const written = v.toFixed(2);
  for (let i = 0; i < written.length; i++) buf[len++] = written.charCodeAt(i);
}

/** Writes paths on the paper of one viewport: drawing coordinates put on the paper by `t` and `axis`, as `drawingToScreen` puts them. */
export interface PaperPath {
  /** Each item as `M`, the point `a` gives, `L`, the point `b` gives, one after the other: the text a segment's template string and `join('')` gave. */
  segments<S>(items: readonly S[], a: (item: S) => Pt, b: (item: S) => Pt): string;
  /** Each ring as `M`, its points with `L` between them, then `Z`, one after the other: the text `rings.map(loop).join('')` gave. */
  rings(rings: readonly (readonly Pt[])[]): string;
}

export function paperPath(t: ViewTransform, axis: SectionAxisName): PaperPath {
  const point = (p: Pt): void => {
    const s = drawingToScreen(p, t, axis);
    fixed2(s.x);
    buf[len++] = SPACE;
    fixed2(s.y);
  };
  return {
    segments(items, a, b) {
      len = 0;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        room(2 * POINT_ROOM + 2);
        buf[len++] = M;
        point(a(item));
        buf[len++] = L;
        point(b(item));
      }
      return text();
    },
    rings(rings) {
      len = 0;
      for (const ring of rings) {
        room(1);
        buf[len++] = M;
        for (let i = 0; i < ring.length; i++) {
          room(POINT_ROOM + 1);
          if (i > 0) buf[len++] = L;
          point(ring[i]);
        }
        room(1);
        buf[len++] = Z;
      }
      return text();
    },
  };
}
