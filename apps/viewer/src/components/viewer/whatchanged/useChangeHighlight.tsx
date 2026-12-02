/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The changed elements of a drawing to show in red, in the app only (#972): none while the highlight is hidden or nothing
 * is marked. What draws them must keep them out of every print: the sheet paper puts them in a group that the SVG, PDF and
 * DXF exports leave out (`data-export-ignore`), and the drafting view paints them on its own overlay.
 */

import { useMemo } from 'react';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import type { SectionAxisName, ViewTransform } from '@/drafting/frame';
import type { DraftShape } from '@/drafting/types';
import { useWhatChanged } from '@/whatchanged/baseline';
import { changedShapes } from '@/whatchanged/highlight';
import { shapePath } from '../drafting/DraftOverlay';

const NONE: DraftShape[] = [];

export function useChangeHighlight(drawing: Drawing2D | null): DraftShape[] {
  const guids = useWhatChanged((s) => s.highlightGuids);
  const shown = useWhatChanged((s) => s.highlightShown);
  return useMemo(() => (shown ? changedShapes(drawing, guids) : NONE), [drawing, guids, shown]);
}

/** The red of the highlight, line and fill. */
export const CHANGE_RED = '#dc2626';
export const CHANGE_RED_FILL = 'rgba(220,38,38,0.28)';

/**
 * The highlight inside a viewport of a sheet, in paper millimetres. An editing aid (`data-export-ignore`, `data-print-ignore`):
 * the SVG export, the print and the PDF made from it leave it out, and the DXF reads only what carries a layer tag.
 */
export function ChangeHighlightPaper({ shapes, transform, axis }: { shapes: readonly DraftShape[]; transform: ViewTransform; axis: SectionAxisName }) {
  if (shapes.length === 0) return null;
  return (
    <g data-export-ignore="true" data-print-ignore="true" data-change-highlight="true" pointerEvents="none">
      <path d={shapes.map((s) => shapePath(s, transform, axis)).join('')} fill={CHANGE_RED_FILL} fillRule="evenodd" stroke={CHANGE_RED} strokeWidth={0.5} />
    </g>
  );
}

/** The highlight of a viewport's drawing (the hook and the paper in one), for a caller that has nothing else to do with the shapes. */
export function ChangeHighlightOf({ drawing, transform, axis }: { drawing: Drawing2D | null; transform: ViewTransform; axis: SectionAxisName }) {
  return <ChangeHighlightPaper shapes={useChangeHighlight(drawing)} transform={transform} axis={axis} />;
}
