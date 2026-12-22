/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What the issue hands a sheet's paper when it draws it in slices (`issue/capture-sliced.ts`). The paper is drawn by the
 * same components as on the Wall; two things change, and only while this context is given:
 *
 * - `queue`: the heavy values of a viewport (its styled drawing, its pens, its symbols off the wall lines) are not worked
 *   out inside a render, which React cannot stop in the middle. The render takes "not there yet" and leaves the work on
 *   the queue (`memoOnLater`); the issue works it out in turns and draws the paper again, which then finds them.
 *   A viewport with a value "not there yet" is not drawn at all (`ViewportContent.pending`, `PENS_LATER`): an element put
 *   in the page early and changed later could write its attributes in another order than one put there whole.
 * - `pens`: a pen's line work is megabytes of path data on a large model. It is kept out of the page: the path carries a
 *   short mark in the place of its `d` (same position among its attributes), and the issue puts the data back in the SVG
 *   text (`withPenData`). The browser neither parses nor lays out the line work of a paper nobody sees.
 *
 * Without the context (the Wall, the sheet editor, every other export) nothing changes.
 */

import { createContext } from 'react';
import type { MemoQueue } from './shared-memo';

/** The attribute that stands where a pen's `d` goes. */
export const PEN_DATA_ATTRIBUTE = 'data-pen-d';

/** What XML text would write differently in an attribute than it is given: path data holding any of it stays in the page. */
const NOT_PLAIN = /[&<>"\t\n\r\u00a0]/;

/** The pens' path data kept out of the page, each under the mark its path carries. */
export class PenData {
  /** Part of every mark, so no text on a sheet can be taken for one. */
  readonly nonce = `p${Math.random().toString(36).slice(2, 10).padEnd(8, '0')}`; // always eight after the p: 0.5 alone gives one
  private readonly values: string[] = [];
  private readonly marks = new WeakMap<object, string | null>();

  /** The mark for the path data `d` of `holder` (the pen it belongs to: the same pen is given the same mark), or null when it must stay in the page. */
  markOf(holder: object, d: string): string | null {
    const known = this.marks.get(holder);
    if (known !== undefined) return known;
    const mark = NOT_PLAIN.test(d) ? null : `${this.nonce}:${this.values.push(d) - 1}`;
    this.marks.set(holder, mark);
    return mark;
  }

  /** How many paths were given a mark. */
  get count(): number {
    return this.values.length;
  }

  /**
   * `text` (an SVG document written from the page) with every mark replaced by its path data, as the `d` attribute it
   * stands for; `marked` is how many marks the page held. Null when the text does not hold exactly that many: the
   * caller then draws the paper with its data in the page.
   */
  restoredIn(text: string, marked: number): string | null {
    let found = 0;
    const out = text.replace(new RegExp(` ${PEN_DATA_ATTRIBUTE}="${this.nonce}:(\\d+)"`, 'g'), (_, i: string) => {
      found++;
      return ` d="${this.values[Number(i)]}"`;
    });
    return found === marked ? out : null;
  }
}

export interface PaperCapture {
  /** Where a render leaves the heavy values it did not work out; null: they are worked out in the render (the last drawing of a paper). */
  queue: MemoQueue | null;
  /** Where the pens' path data goes instead of the page; null: it stays in the page. */
  pens: PenData | null;
}

export const PaperCaptureContext = createContext<PaperCapture | null>(null);

/** A path's data as its attribute: `d`, or the mark that stands for it while the issue keeps the pens' data out of the page. */
export function pathData(capture: PaperCapture | null, holder: object, d: string): { d: string } | { [PEN_DATA_ATTRIBUTE]: string } {
  const mark = capture?.pens?.markOf(holder, d) ?? null;
  return mark === null ? { d } : { [PEN_DATA_ATTRIBUTE]: mark };
}
