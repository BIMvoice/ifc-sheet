/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The drawing-quality ratchet (#994): the drafting faults of a model's annotated starting set, counted per sheet and kind, against
 * the accepted counts in `benchmark/quality/<model>.json`. A count may only fall. Pure: the gate that draws the sets and reads and
 * writes the files is `src/drawing-quality.models.test.ts`. It sits outside `src/` because only tests read it, so it is not built
 * into the package.
 */

import { DRAWING_FAULT_KINDS, type DrawingFaultKind } from '../src/drawing-check-types.js';

/** The fault counts of one model: by sheet number (every sheet of the set, a clean one with `{}`), then by kind. */
export type QualityCounts = Record<string, Partial<Record<DrawingFaultKind, number>>>;

/** `benchmark/quality/<model>.json`. */
export interface QualityBaseline {
  note: string;
  /** Set on a file nobody has recorded yet; the gate fails on it and says how to record it. */
  placeholder?: true;
  sheets: QualityCounts;
}

/** What the ratchet reads of a fault: where it is and what it says. */
export interface FaultPlace {
  sheet: string;
  kind: DrawingFaultKind;
  at: { x: number; y: number };
  message: string;
}

export interface QualityChange {
  sheet: string;
  kind: DrawingFaultKind;
  accepted: number;
  now: number;
}

export interface QualityDiff {
  /** Counts above the accepted ones, each with every fault of that sheet and kind as it is now. */
  rises: (QualityChange & { faults: FaultPlace[] })[];
  falls: QualityChange[];
  /** Sheets the set has now and the baseline does not, and the reverse. */
  sheetsAdded: string[];
  sheetsGone: string[];
}

export const QUALITY_CHECK = 'pnpm --filter @bimvoice/ifcsheet quality';
export const QUALITY_UPDATE = 'pnpm --filter @bimvoice/ifcsheet quality:update';
export const QUALITY_UPDATE_RISE = `IFCSHEET_QUALITY_ALLOW_RISE=1 ${QUALITY_UPDATE}`;

/** The counts of `faults` on `sheets` (the set's sheet numbers, in order): sheets in that order, kinds in the check's order. */
export function qualityCounts(sheets: readonly string[], faults: readonly Pick<FaultPlace, 'sheet' | 'kind'>[]): QualityCounts {
  const counts: QualityCounts = {};
  for (const sheet of sheets) counts[sheet] = {};
  for (const kind of DRAWING_FAULT_KINDS) {
    for (const f of faults) {
      if (f.kind !== kind) continue;
      const of = (counts[f.sheet] ??= {});
      of[kind] = (of[kind] ?? 0) + 1;
    }
  }
  return counts;
}

/** `now` against `accepted`. A sheet only one side has counts as zero on the other, and is listed as added or gone. */
export function compareQuality(accepted: QualityCounts, now: QualityCounts, faults: readonly FaultPlace[]): QualityDiff {
  const diff: QualityDiff = { rises: [], falls: [], sheetsAdded: Object.keys(now).filter((s) => !(s in accepted)), sheetsGone: Object.keys(accepted).filter((s) => !(s in now)) };
  for (const sheet of [...Object.keys(now), ...diff.sheetsGone]) {
    for (const kind of DRAWING_FAULT_KINDS) {
      const change: QualityChange = { sheet, kind, accepted: accepted[sheet]?.[kind] ?? 0, now: now[sheet]?.[kind] ?? 0 };
      if (change.now > change.accepted) diff.rises.push({ ...change, faults: faults.filter((f) => f.sheet === sheet && f.kind === kind) });
      else if (change.now < change.accepted) diff.falls.push(change);
    }
  }
  return diff;
}

/** Whether the baseline is exactly what the set gives now. */
export function sameQuality(diff: QualityDiff): boolean {
  return diff.rises.length === 0 && diff.falls.length === 0 && diff.sheetsAdded.length === 0 && diff.sheetsGone.length === 0;
}

/**
 * What the gate says of `model`: nothing when the counts are the accepted ones. A rise names the sheet, the kind and the place on
 * the paper of each fault of that kind there; a fall, or a changed list of sheets, asks for the update command.
 */
export function qualityMessage(model: string, diff: QualityDiff): string[] {
  if (sameQuality(diff)) return [];
  const lines: string[] = [];
  for (const r of diff.rises) {
    lines.push(`${model}: sheet ${r.sheet}: ${r.kind} rose from ${r.accepted} to ${r.now}. The ${r.kind} faults on the sheet now:`);
    for (const f of r.faults) lines.push(`    at ${f.at.x}, ${f.at.y} mm: ${f.message}`);
  }
  if (diff.rises.length > 0) lines.push(`  A count may only fall: fix the drawing (\`ifcsheet check-drawings <model.ifc> --annotate\` lists the faults). If the rise is intended, record it with \`${QUALITY_UPDATE_RISE}\` and say why in the pull request.`);
  for (const f of diff.falls) lines.push(`${model}: sheet ${f.sheet}: ${f.kind} fell from ${f.accepted} to ${f.now}.`);
  if (diff.sheetsAdded.length > 0) lines.push(`${model}: sheets not in the baseline: ${diff.sheetsAdded.join(', ')}.`);
  if (diff.sheetsGone.length > 0) lines.push(`${model}: sheets of the baseline that are no longer in the set: ${diff.sheetsGone.join(', ')}.`);
  if (diff.rises.length === 0) lines.push(`  Nothing got worse; the baseline is behind. Run \`${QUALITY_UPDATE}\` and commit the benchmark/quality/ diff.`);
  return lines;
}

/** Whether the update may write: a rise over a recorded baseline needs `allowRise`. */
export function mayRecord(diff: QualityDiff, recorded: boolean, allowRise: boolean): boolean {
  return !recorded || allowRise || diff.rises.length === 0;
}
