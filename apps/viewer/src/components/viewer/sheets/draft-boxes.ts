/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The boxes of a viewport's drafts on the paper, for the view's title to keep clear of (`viewTitleLayout`), as the engine's PDF has it
 * (`printedPaperBoxes`). With the reference marks alone in hand the title printed across the dimension strings under a plan.
 */

import { useMemo } from 'react';
import { printedBoxes } from '@/drafting/cross-ref-title-boxes';
import type { DraftEntity } from '@/drafting/types';

interface PaperBox { x0: number; y0: number; x1: number; y1: number }
type P = { x: number; y: number };

export interface DraftBoxesInput {
  drafts: readonly DraftEntity[];
  /** What annotation is scaled by at the viewport's scale (`annotationFactor`). */
  factor: number;
  /** A drawing point on the paper. */
  toPaper: (p: P) => P;
  /** The viewport's crop, paper mm. */
  clip: { x: number; y: number; width: number; height: number };
  /** Whether a draft prints: its layer shows. */
  shows: (d: DraftEntity) => boolean;
  /** Whether a draft prints past the crop (a detail's dimensions). */
  pastCrop: (d: DraftEntity) => boolean;
}

/** The part of each draft's box that prints, paper mm: cut at the crop, none for a draft on a hidden layer or wholly outside the crop. */
export function useDraftPaperBoxes({ drafts, factor, toPaper, clip, shows, pastCrop }: DraftBoxesInput): PaperBox[] {
  const [o, e] = [toPaper({ x: 0, y: 0 }), toPaper({ x: 1, y: 1 })];
  // The paper's y runs down: a drawing whose y does too has its up at -y.
  const up = e.y > o.y ? -1 : 1;
  const right = e.x < o.x ? -1 : 1;
  const boxes = useMemo(() => drafts.map((d) => ({ d, box: printedBoxes([d], factor, up, right)[0] })), [drafts, factor, up, right]);
  return boxes.flatMap(({ d, box }) => {
    if (!box || !shows(d)) return [];
    const [a, b] = [toPaper(box.min), toPaper(box.max)];
    const whole = { x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y) };
    if (pastCrop(d)) return [whole];
    const cut = { x0: Math.max(whole.x0, clip.x), y0: Math.max(whole.y0, clip.y), x1: Math.min(whole.x1, clip.x + clip.width), y1: Math.min(whole.y1, clip.y + clip.height) };
    return cut.x0 <= cut.x1 && cut.y0 <= cut.y1 ? [cut] : [];
  });
}
