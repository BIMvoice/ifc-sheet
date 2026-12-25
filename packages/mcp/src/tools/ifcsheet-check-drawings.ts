/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * `ifcsheet_check_drawings` (#994): the drafting faults on the printed sheets of the session's drawing set. The set is drawn as the
 * PDF and DXF tools draw it (`drawSet`, the drafts of ifcsheet_annotate or a loaded project included) and the engine's drawing check
 * (`@bimvoice/ifcsheet` `checkDrawings`) lists what is wrong on the paper. Read-only: nothing in the set changes. A fault with a safe fix says
 * `safe_fix: true` and what the fix is; `ifcsheet_fix_drawings` applies them. The list is paged.
 */

import { checkDrawings, countFaults, DEFAULT_MAX_LEADER_MM, DEFAULT_MIN_TEXT_MM, describeDrawingFault, DRAWING_FAULT_KINDS, type DrawingFaultKind } from '@bimvoice/ifcsheet';
import { drawLanguage, drawSet } from './ifcsheet-draw.js';
import { getSheetSet } from './ifcsheet-store.js';
import { DOCUMENT_ID, findSheet, invalid, optChoice, optNumber, text } from './ifcsheet-shared.js';
import type { ToolGroup } from './ifcsheet-tool-group.js';
import type { Tool } from './types.js';
import { okResult } from './util.js';

/** The most faults one call returns. */
const MAX_LIMIT = 200;
const DEFAULT_LIMIT = 50;

function list(input: Record<string, unknown>, key: string): string[] | undefined {
  const v = input[key];
  if (v === undefined) return undefined;
  if (!Array.isArray(v) || v.some((s) => typeof s !== 'string' || s.trim() === '')) throw invalid(`${key} must be a list of non-empty strings.`);
  return v as string[];
}

export const ifcsheetCheckDrawings: Tool = {
  name: 'ifcsheet_check_drawings',
  description:
    `Check the printed sheets of a drawing set for drafting faults: a text over another text, over a line of another dimension, over the line of a level mark or over the outline of a cut face (text-over-text, text-over-dimension-line, text-over-level-line, text-over-cut); the annotation of one view over the drawing of the view beside it (over-neighbour-drawing); anything outside the frame or over the title block (outside-frame, over-title-block); the ticks of a dimension or a level triangle without their figure (mark-without-figure); a dimension figure further than max_leader_mm from its line (long-leader, default ${DEFAULT_MAX_LEADER_MM} mm); a text under ${DEFAULT_MIN_TEXT_MM} mm high on paper (text-too-small). The set is drawn as ifcsheet_export_pdf draws it, with the drafts ifcsheet_annotate or a loaded project hold, so run ifcsheet_annotate first to check an annotated set. This is not ifcsheet_check_readiness (what the IFC lacks) nor the title block values a layout cuts short (readiness with a project). Read-only: nothing is changed (ifcsheet_fix_drawings applies the safe fixes). Returns counts (total, errors, warnings, by_kind) and, paged by offset and limit (default ${DEFAULT_LIMIT}, at most ${MAX_LIMIT}), faults in a fixed order (sheet order, then kind, then place on the paper): sheet, kind, severity (error or warning), at {x, y} and box {x0, y0, x1, y1} in paper millimetres from the top-left corner, items (the texts, strokes or viewports involved with the drafted entity id, view id and shape where they have one), message and safe_fix (true when a fix that cannot make the drawing worse exists: a dimension figure far from its line goes back to its place, a text over another text moves to a free place; then fix says which) . next_offset is set when more follow. Filter with sheets (ids or numbers), kinds and severity.`,
  scope: 'read',
  inputSchema: {
    type: 'object',
    properties: {
      document_id: DOCUMENT_ID,
      sheets: { type: 'array', items: { type: 'string' }, description: 'Only these sheets (ids or numbers from ifcsheet_list_sheets). Default: all.' },
      kinds: { type: 'array', items: { type: 'string', enum: [...DRAWING_FAULT_KINDS] }, description: 'Only these kinds of fault. Default: all.' },
      severity: { type: 'string', enum: ['error', 'warning'], description: 'Only faults of this severity. Default: both.' },
      max_leader_mm: { type: 'number', minimum: 1, maximum: 500, description: `The longest leader a dimension figure may have, paper millimetres. Default ${DEFAULT_MAX_LEADER_MM}.` },
      offset: { type: 'integer', minimum: 0, description: 'How many faults to skip (paging). Default 0.' },
      limit: { type: 'integer', minimum: 1, maximum: MAX_LIMIT, description: `How many faults to return. Default ${DEFAULT_LIMIT}.` },
    },
    required: ['document_id'],
    additionalProperties: false,
  },
  async handler(input, ctx) {
    const entry = getSheetSet(ctx, text(input, 'document_id'));
    const only = list(input, 'sheets')?.map((ref) => findSheet(entry.set.document, ref).id);
    const kinds = list(input, 'kinds');
    for (const k of kinds ?? []) if (!(DRAWING_FAULT_KINDS as readonly string[]).includes(k)) throw invalid(`kinds: '${k}' is not a kind of fault.`, { kinds: [...DRAWING_FAULT_KINDS] });
    const severity = optChoice(input, 'severity', ['error', 'warning'] as const);
    const maxLeader = optNumber(input, 'max_leader_mm', 1, 500);
    const offset = optNumber(input, 'offset', 0, 1_000_000, true) ?? 0;
    const limit = optNumber(input, 'limit', 1, MAX_LIMIT, true) ?? DEFAULT_LIMIT;
    const drawn = await drawSet(entry, entry.model);
    const sheets = only ? drawn.sheets.filter((s) => only.includes(s.sheetId)) : drawn.sheets;
    const all = checkDrawings(sheets, maxLeader !== undefined ? { maxLeaderMm: maxLeader } : {})
      .filter((f) => (!kinds || kinds.includes(f.kind as DrawingFaultKind)) && (!severity || f.severity === severity));
    const counts = countFaults(all);
    const language = drawLanguage(entry.set.document);
    const page = all.slice(offset, offset + limit);
    const next = offset + limit < all.length ? offset + limit : undefined;
    return okResult(
      all.length === 0 ? `No drafting fault on ${sheets.length} sheet${sheets.length === 1 ? '' : 's'}.` : `${counts.total} drafting fault${counts.total === 1 ? '' : 's'} on ${sheets.length} sheet${sheets.length === 1 ? '' : 's'} (${counts.errors} error${counts.errors === 1 ? '' : 's'}, ${counts.warnings} warning${counts.warnings === 1 ? '' : 's'}); showing ${page.length} from ${offset}.`,
      {
        document_id: entry.id,
        sheets_checked: sheets.map((s) => s.number),
        counts: { total: counts.total, errors: counts.errors, warnings: counts.warnings, by_kind: counts.byKind },
        offset,
        ...(next !== undefined ? { next_offset: next } : {}),
        faults: page.map((f) => ({ sheet: f.sheet, kind: f.kind, severity: f.severity, at: f.at, box: f.box, items: f.items, ...(f.value !== undefined ? { value: f.value } : {}), message: describeDrawingFault(f, language), safe_fix: f.safeFix, ...(f.fix ? { fix: f.fix } : {}) })),
      },
    );
  },
};

export const toolGroup: ToolGroup = { order: 80, tools: [ifcsheetCheckDrawings] };
