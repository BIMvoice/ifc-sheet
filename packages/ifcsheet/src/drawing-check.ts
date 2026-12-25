/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The drawing check (#994): the drafting faults of the printed sheets, listed per sheet with their place on the paper. It reads
 * `SheetGraphic`, what the PDF and DXF print, so it checks what prints: its texts and strokes (the drafted ones carry their entity, view
 * and kind, `SheetRef`), the outlines of the cut faces, the drawings' boxes, the frame and the title block.
 *
 * What it does not repeat: the model-readiness report (`ifcsheet check`, `readiness.ts`) says what the IFC lacks; the title block
 * values a layout cuts short are `projectTitleBlockMisfits` (`project-title-block-fit.ts`), reported by `ifcsheet check --project`.
 * Measures that stood in this engine's tests alone are the same ones: the turned box of a text (`textPaperBox`, `title-clear.ts`),
 * the index of boxes (`labels/rect-index.ts`).
 *
 * Pure and deterministic: the same sheets give the same list, in sheet order, then by kind, then by place on the paper.
 */

import { boxOfPoints } from './drawing-check-geometry.js';
import { entryOf, longLeader, markWithoutFigure, outsideFrame, overNeighbourDrawing, overTitleBlock, textOverCut, textOverDimensionLine, textOverLevelLine, textOverText, textTooSmall, type SheetScene } from './drawing-check-rules.js';
import { fixOf, textMover } from './drawing-fix-place.js';
import { DEFAULT_MAX_LEADER_MM, DEFAULT_MIN_TEXT_MM, DRAWING_FAULT_KINDS, SEVERITY_OF, type DrawingCheckOptions, type DrawingFault, type FoundFault } from './drawing-check-types.js';
import type { SheetGraphic } from './sheet-graphic.js';

export { DRAWING_FAULT_KINDS, DEFAULT_MAX_LEADER_MM, DEFAULT_MIN_TEXT_MM, type DrawingCheckOptions, type DrawingFault, type DrawingFaultItem, type DrawingFix, type DrawingFaultKind, type DrawingSeverity } from './drawing-check-types.js';

function sceneOf(sheet: SheetGraphic): SheetScene {
  const [frame, ...block] = sheet.frame;
  return {
    sheet,
    texts: sheet.texts.filter((t) => t.text.trim() !== '').map(entryOf),
    strokes: sheet.strokes ?? [],
    frame: frame ? boxOfPoints(frame) : null,
    titleBlock: block.length > 0 ? boxOfPoints(block.flat()) : null,
  };
}

const sortKey = (f: DrawingFault): string => f.items.map((i) => `${i.text ?? ''}|${i.entity ?? ''}|${i.viewId ?? ''}|${i.part ?? ''}`).join('/');

/** The faults of one sheet, sorted by kind, then down and across the paper. */
export function checkSheet(sheet: SheetGraphic, options: DrawingCheckOptions = {}): DrawingFault[] {
  const scene = sceneOf(sheet);
  const found: FoundFault[] = [
    ...textOverText(scene), ...textOverDimensionLine(scene), ...textOverLevelLine(scene), ...textOverCut(scene), ...overNeighbourDrawing(scene), ...outsideFrame(scene), ...overTitleBlock(scene),
    ...markWithoutFigure(scene), ...longLeader(scene, options.maxLeaderMm ?? DEFAULT_MAX_LEADER_MM), ...textTooSmall(scene, options.minTextMm ?? DEFAULT_MIN_TEXT_MM),
  ];
  const moveOf = textMover(scene);
  return found
    .map((f): DrawingFault => {
      const fix = fixOf(f, moveOf, scene.texts);
      return { sheet: sheet.number, sheetId: sheet.sheetId, severity: SEVERITY_OF[f.kind], safeFix: fix !== undefined, ...f, ...(fix ? { fix } : {}) };
    })
    .sort((a, b) => DRAWING_FAULT_KINDS.indexOf(a.kind) - DRAWING_FAULT_KINDS.indexOf(b.kind) || a.at.y - b.at.y || a.at.x - b.at.x || (sortKey(a) < sortKey(b) ? -1 : sortKey(a) > sortKey(b) ? 1 : 0));
}

/** The faults of every sheet, in the order the sheets are given. */
export function checkDrawings(sheets: readonly SheetGraphic[], options: DrawingCheckOptions = {}): DrawingFault[] {
  return sheets.flatMap((s) => checkSheet(s, options));
}

export interface DrawingCheckCounts {
  total: number;
  errors: number;
  warnings: number;
  byKind: Partial<Record<DrawingFault['kind'], number>>;
}

export function countFaults(faults: readonly DrawingFault[]): DrawingCheckCounts {
  const byKind: DrawingCheckCounts['byKind'] = {};
  for (const f of faults) byKind[f.kind] = (byKind[f.kind] ?? 0) + 1;
  const errors = faults.filter((f) => f.severity === 'error').length;
  return { total: faults.length, errors, warnings: faults.length - errors, byKind };
}
