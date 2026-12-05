/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * `ifcsheet_fix_drawings` (#994): the safe fixes of `ifcsheet_check_drawings`, applied in one step to the drafts of the session's set.
 * The engine's `fixDrawings` changes the drafts, draws the sheets again, checks them again and takes back a fix that leaves a new
 * fault. One undo step (ifcsheet_undo); with dry_run nothing is kept.
 */

import { DEFAULT_MAX_LEADER_MM, countFaults, describeFixChange, fixDrawings, readProjectSet, type DraftEntity } from '@bimvoice/ifcsheet';
import { withDrafts } from '@bimvoice/ifcsheet/headless';
import { drawLanguage, drawSet } from './ifcsheet-draw.js';
import { getSheetSet, replaceSheetDocument } from './ifcsheet-store.js';
import { DOCUMENT_ID, DRY_RUN, dryPrefix, invalid, optBoolean, optNumber, text, workingEntry } from './ifcsheet-shared.js';
import type { ToolGroup } from './ifcsheet-tool-group.js';
import type { Tool } from './types.js';
import { okResult } from './util.js';

/** The drafts a loaded project (or an earlier call) left in the set's document. */
function draftsOf(document: object): DraftEntity[] {
  const raw = document as Record<string, unknown>;
  return Array.isArray(raw.drafts) ? readProjectSet(raw).drafts : [];
}

export const ifcsheetFixDrawings: Tool = {
  name: 'ifcsheet_fix_drawings',
  description:
    `Apply the safe fixes of ifcsheet_check_drawings to the set's drafted annotation, in one step: a dimension figure that sits further than max_leader_mm from its line goes back to its own place on the line (default-figure-place, long-leader faults), and a plain text printed over another text moves to the nearest free place on the paper, clear of every other text, line, view, the frame and the title block (move-text, text-over-text faults). Every other kind of fault needs a decision and is left as it is (its safe_fix is false). The fix is proved: the sheets are drawn again and checked again, and a fix that leaves a fault the first check did not have is taken back (reverted). One undo step (ifcsheet_undo). With dry_run true nothing is kept: the same result, as a plan. Returns the number of faults before and after, applied [{sheet, kind, entity, do, message, by_mm}] (the draft changed and what was done), reverted, and the faults left (counts by kind). The model is never changed: only drafts of the drawing set are.`,
  scope: 'read',
  inputSchema: {
    type: 'object',
    properties: {
      document_id: DOCUMENT_ID,
      dry_run: DRY_RUN,
      max_leader_mm: { type: 'number', minimum: 1, maximum: 500, description: `The longest leader a dimension figure may have before it is put back, paper millimetres. Default ${DEFAULT_MAX_LEADER_MM}.` },
    },
    required: ['document_id'],
    additionalProperties: false,
  },
  async handler(input, ctx) {
    const session = getSheetSet(ctx, text(input, 'document_id'));
    const dry = optBoolean(input, 'dry_run') ?? false;
    const maxLeader = optNumber(input, 'max_leader_mm', 1, 500);
    const entry = workingEntry(session, dry);
    const doc = entry.set.document;
    const options = maxLeader !== undefined ? { maxLeaderMm: maxLeader } : {};
    const drawn = await drawSet(entry, entry.model);
    const drafts = draftsOf(doc);
    if (drafts.length === 0) throw invalid('The set holds no drafted annotation to fix: run ifcsheet_annotate first, or load a project that has drafts.');
    const result = await fixDrawings({
      drafts, sheets: drawn.sheets, options,
      redraw: async (next) => (await drawSet({ ...entry, set: { ...entry.set, document: withDrafts(doc, next) } }, entry.model)).sheets,
    });
    if (result.changes.length > 0) replaceSheetDocument(entry, withDrafts(doc, result.drafts));
    const language = drawLanguage(doc);
    const fixes = result.changes.map((c) => ({ sheet: c.sheet, kind: c.kind, entity: c.entity, do: c.do, message: describeFixChange(c, language), ...(c.byMm ? { by_mm: c.byMm } : {}) }));
    const before = countFaults(result.before);
    const after = countFaults(result.after);
    return okResult(
      dryPrefix(dry, result.changes.length === 0 ? `No safe fix to apply: ${before.total} drafting fault${before.total === 1 ? '' : 's'} left as they are.` : `${dry ? 'Would apply' : 'Applied'} ${result.changes.length} safe fix${result.changes.length === 1 ? '' : 'es'}: ${before.total} drafting fault${before.total === 1 ? '' : 's'} before, ${after.total} after.`),
      {
        document_id: entry.id, dry_run: dry, applied: fixes, reverted: result.reverted.map((c) => ({ sheet: c.sheet, kind: c.kind, entity: c.entity, do: c.do })),
        before: { total: before.total, by_kind: before.byKind }, after: { total: after.total, by_kind: after.byKind },
      },
    );
  },
};

export const toolGroup: ToolGroup = { order: 85, tools: [ifcsheetFixDrawings] };
