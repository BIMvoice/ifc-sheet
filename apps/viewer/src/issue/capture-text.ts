/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A sheet's SVG text written without the paper in the page, for the issue (`capture.ts`, `paper: 'text'`).
 *
 * 1. The paper's components are run under React with no element given to it (`paper-records.ts`), in slices as
 *    `capture-sliced.ts` does it: a viewport's styled drawing, its pens and its symbols are worked out between two
 *    renders, in turns. React commits components only; no SVG element is made, laid out or serialized by the page.
 * 2. The text is written from what the components returned (`svg-text.ts`), a bounded number of nodes and of
 *    characters at a time (`TEXT_NODES`, `TEXT_CHARS`), then joined the same way, the page given a turn between two
 *    steps (`paper-text` on the timeline). The records are those of one instant: what the page commits while the text
 *    is written is not read (`PaperRecords.freeze`).
 *
 * The text is the one React's paper gives through `sheetSvgText` (`capture-text.fzk.test.tsx`). A paper that holds
 * something the writer does not write (`NeedsReact`) is not written here, and is given up on as soon as that is known:
 * the caller draws that sheet another way.
 */

import type { ReactElement } from 'react';
import type { Root } from 'react-dom/client';
import type { ProjectSheet } from '@/project/types';
import { drawSliced, type SlicedSeams } from './capture-sliced';
import { PaperRecords, withoutElements } from './paper-records';
import { documentAround, NeedsReact, paperElement, SvgTextWriter } from './svg-text';
import { breather, phase } from './turns';

/** Nodes (an element, a text, a component's result) written in one step. */
const TEXT_NODES = 400;
/** Characters written in one step, and joined in one: an element's own cost is its attributes, and a pen's path data is one of them, megabytes in one node. */
const TEXT_CHARS = 2_000_000;
/** The longest the steps run before the page gets a turn, ms. */
const STEP_MS = 30;

/** How a sheet's text was written without the page. */
export interface TextPaper {
  text: string;
  /** How many times the components were run (`SlicedPaper.passes`). */
  passes: number;
  /** The values worked out between two runs, by kind (`SlicedPaper.later`). */
  later: Record<string, number>;
  /** How many steps the text was written in. */
  steps: number;
}

/**
 * Writes the text of `paper` (a `WallSheet` of `sheet`). `needsReact`: it holds something the writer does not write,
 * named; `blank`: the paper is not among what was drawn; `timeout` and `aborted` as `drawSliced`. `settle` waits for
 * what the paper's effects settle, as the other ways do before they read the page.
 */
export async function drawText(
  root: Root, paper: ReactElement, sheet: ProjectSheet, waitMs: number, settle: () => Promise<void>, signal?: AbortSignal, seams: SlicedSeams = {},
): Promise<TextPaper | { needsReact: string } | 'blank' | 'timeout' | 'aborted'> {
  const records = new PaperRecords();
  // Not gone on with once the paper is known to hold something the writer does not write.
  const drawn = await drawSliced(root, withoutElements(paper, records), waitMs, signal, seams, false, () => records.needsReact !== null);
  if (signal?.aborted) return 'aborted';
  if (records.needsReact !== null) return { needsReact: records.needsReact };
  if (drawn === 'timeout' || drawn === 'aborted') return drawn;
  const settled = phase('paper-settle');
  seams.step?.('settle');
  await settle();
  settled();
  if (signal?.aborted) return 'aborted';
  if (records.needsReact !== null) return { needsReact: records.needsReact };
  records.freeze();
  const written = phase('paper-text');
  try {
    const drawnBy = (element: object) => records.of(element);
    const svg = paperElement(drawnBy(paper)?.out, sheet.id, drawnBy);
    if (!svg) return 'blank';
    const writer = new SvgTextWriter(svg.props.children, drawnBy);
    const breathe = breather(STEP_MS);
    const nodes = seams.textNodes ?? TEXT_NODES;
    const chars = seams.textChars ?? TEXT_CHARS;
    let steps = 1;
    while (!writer.step(nodes, chars)) {
      steps++;
      seams.step?.('text');
      await breathe();
      if (signal?.aborted) return 'aborted';
    }
    while (!writer.gather(chars)) {
      seams.step?.('join');
      await breathe();
      if (signal?.aborted) return 'aborted';
    }
    return { text: documentAround(svg.props, sheet, writer.text()), passes: drawn.passes, later: drawn.later, steps };
  } catch (error) {
    if (error instanceof NeedsReact) return { needsReact: error.what };
    throw error;
  } finally {
    written();
  }
}
