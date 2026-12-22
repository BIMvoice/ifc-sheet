/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A sheet's paper drawn in slices, for the issue (`capture.ts`, `paper: 'sliced'`). The paper is drawn by the same
 * components as everywhere (`WallSheet`): nothing of the drawing is written twice. What changes is when its heavy
 * values are worked out and where its line work is held (`components/viewer/sheets/paper-capture.ts`):
 *
 * 1. The paper is drawn with a queue. A viewport's styled drawing, its pens and its symbols off the wall lines are not
 *    worked out in the render, which React cannot stop inside one component; the render takes "not there yet" and
 *    leaves the work on the queue. A viewport that took one draws nothing in that drawing of the paper: its elements
 *    are first put in the page when all three are there, so they are written as a paper drawn in one go writes them.
 * 2. The queue is worked out here, one value at a time, a turn of the page between two values and between the steps
 *    of one (`turns.ts`), each under its own measure (`paper-style`, `paper-pens`, `paper-symbols`). A Cancel is seen
 *    at every step: the value being worked out is dropped, never kept half made.
 * 3. The paper is drawn again and finds the values; a drawing that has arrived asks for its pens, so this repeats
 *    until a drawing leaves the queue empty. A last drawing, with no queue, is the one that is read: whatever a later
 *    render of it needs is worked out in that render, as on the Wall, so nothing "not there yet" can be read.
 *
 * All along, the pens' path data stays out of the page (`PenData`); `paperText` puts it back in the SVG text.
 */

import { createElement, Fragment, startTransition, useEffect, type ReactNode } from 'react';
import type { Root } from 'react-dom/client';
import { EDITING_AIDS, sheetSvgText } from '@/components/viewer/sheets/sheet-export';
import { PaperCaptureContext, PEN_DATA_ATTRIBUTE, PenData, type PaperCapture } from '@/components/viewer/sheets/paper-capture';
import type { MemoQueue } from '@/components/viewer/sheets/shared-memo';
import type { ProjectSheet } from '@/project/types';
import { breather, pageTurn, phase } from './turns';

/** Drawings of one paper with a queue before it is drawn without one: a drawing, its pens and symbols take three. */
const MOST_PASSES = 6;
/** The longest a value's steps run before the page gets a turn, ms. */
const STEP_MS = 30;

/** How a sheet's paper was drawn in slices. */
export interface SlicedPaper {
  /** The pens' path data, to put back in the text (`paperText`); null when it was left where the components put it (`keepPensOut` off). */
  pens: PenData | null;
  /** How many times the paper was drawn. */
  passes: number;
  /** How many pieces of work were taken off the queue between two drawings, by kind (`style`, `pens`, `symbols`). */
  later: Record<string, number>;
}

/** What a test puts in the place of the capture's own (`CaptureOptions.slices`). */
export interface SlicedSeams {
  /** Makes the holder of the pens' path data. */
  pens?: () => PenData;
  /** Called at each step of a value being worked out, with its kind (`style`, `pens`, `symbols`), before the page's turn; and, for a text (`capture-text.ts`), before its paper settles (`settle`), at each step of the text being written (`text`) and of its pieces being joined (`join`). */
  step?: (label: string) => void;
  /** How many nodes the text writer writes in one step (`capture-text.ts`); default: its own. */
  textNodes?: number;
  /** About how many characters the text writer writes in one step, and joins in one; default: its own. */
  textChars?: number;
}

/** What a value's turn throws when the person has stopped the issue: the value is left unmade. */
const STOPPED = new Error('the issue was stopped');

let drawings = 0;

/** Tells when the drawing numbered `n` is in the page. */
function InPage({ n, done }: { n: number; done: (n: number) => void }): null {
  useEffect(() => done(n), [n, done]);
  return null;
}

/**
 * Draws `paper` (a `WallSheet`) into `root` in slices. `timeout`: a drawing did not reach the page within `waitMs`;
 * `aborted`: the person stopped it. Either way what is in the page must not be read. `keepPensOut` off: the pens' path
 * data stays where the components put it (a paper with no element in the page, `capture-text.ts`). `giveUp`: asked
 * after each drawing with a queue; true ends it there as `aborted` (the caller knows why it asked).
 */
export async function drawSliced(root: Root, paper: ReactNode, waitMs: number, signal?: AbortSignal, seams: SlicedSeams = {}, keepPensOut = true, giveUp?: () => boolean): Promise<SlicedPaper | 'timeout' | 'aborted'> {
  const pens = keepPensOut ? seams.pens?.() ?? new PenData() : null;
  const pending: { label: string; run: (turn: () => Promise<void>) => Promise<void> }[] = [];
  const queue: MemoQueue = { later: (label, run) => void pending.push({ label, run }) };
  const later: Record<string, number> = {};
  const draw = (capture: PaperCapture): Promise<'in' | 'timeout' | 'aborted'> => new Promise((resolve) => {
    const n = ++drawings;
    const end = (how: 'in' | 'timeout' | 'aborted') => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', stopped);
      resolve(how);
    };
    const stopped = () => end('aborted');
    const timer = setTimeout(() => end('timeout'), waitMs);
    if (signal?.aborted) return end('aborted');
    signal?.addEventListener('abort', stopped, { once: true });
    const done = (which: number) => { if (which === n) end('in'); };
    // A transition, as the other path: React draws the paper's components in slices.
    startTransition(() => root.render(createElement(Fragment, null,
      createElement(PaperCaptureContext.Provider, { value: capture }, paper),
      createElement(InPage, { n, done }))));
  });
  let passes = 0;
  for (let i = 0; i < MOST_PASSES; i++) {
    passes++;
    const render = phase('paper-render');
    const how = await draw({ queue, pens });
    render();
    if (how !== 'in') return how;
    if (giveUp?.()) return 'aborted';
    if (pending.length === 0) break;
    for (const work of pending.splice(0)) {
      await pageTurn();
      if (signal?.aborted) return 'aborted';
      const made = phase(`paper-${work.label}`);
      const breathe = breather(STEP_MS);
      // The turn between two steps of the value: it refuses to go on once the issue is stopped, so `run` rejects before it keeps anything.
      const turn = async () => {
        seams.step?.(work.label);
        await breathe();
        if (signal?.aborted) throw STOPPED;
      };
      try {
        await work.run(turn);
      } catch (error) {
        if (error === STOPPED) return 'aborted';
        throw error;
      } finally {
        made();
      }
      later[work.label] = (later[work.label] ?? 0) + 1;
    }
    await pageTurn();
  }
  const render = phase('paper-render');
  const how = await draw({ queue: null, pens });
  render();
  return how === 'in' ? { pens, passes: passes + 1, later } : how;
}

/** The sheet's SVG text from a paper drawn in slices, its pens' path data put back; null when it could not all be put back. */
export function paperText(svg: SVGSVGElement, sheet: ProjectSheet, pens: PenData): string | null {
  // The marks the text will hold: those of the paper without what the text leaves out.
  const marked = Array.from(svg.querySelectorAll(`[${PEN_DATA_ATTRIBUTE}]`)).filter((el) => el.closest(EDITING_AIDS) === null).length;
  return pens.restoredIn(sheetSvgText(svg, sheet), marked);
}
