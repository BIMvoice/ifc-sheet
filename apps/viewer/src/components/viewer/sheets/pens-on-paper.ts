/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * An export of the sheet on screen (DXF, SVG, print) reads the paper as drawn, so it waits for every viewport's pens
 * (`usePensAhead.ts`). With none waiting, the usual case, it runs at once. With a heavy view still waiting for the pens
 * worker, the page merges what is still out (`mergePendingNow`) and the export runs once the paper has drawn from it. A paper
 * that still has a viewport waiting after `ms` is not exported, and the person is told: the file would lack that view's lines.
 */

import { toast } from '@/components/ui/toast';
import { resolve } from '@/i18n/registry';
import { mergePendingNow } from './pens-ahead';

/** How long the paper may take to draw its pens once the page has merged them, before the export is given up on. */
const PENS_ON_PAPER_MS = 5_000;

export function whenPensDrawn(paper: SVGSVGElement, run: () => void, ms = PENS_ON_PAPER_MS): void {
  const waiting = () => paper.querySelector('[data-pens-pending]') !== null;
  if (!waiting()) {
    run();
    return;
  }
  mergePendingNow();
  const end = Date.now() + ms;
  const check = () => {
    if (!waiting()) run();
    else if (Date.now() < end) setTimeout(check, 16);
    else toast.error(resolve('sheets.pensNotReady'), 'pens-not-ready');
  };
  setTimeout(check, 0);
}
