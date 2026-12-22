/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The drawing check over the acceptance set's committed models (#994, "the acceptance set in CI"): the drafting faults `checkDrawings`
 * finds on each model's starting set are pinned, one line per fault, so a change that makes a drawing worse (or better) shows in a
 * pull request as a changed line. The models are the committed ones of `docs/guide/acceptance-set.md`, so this runs in CI.
 *
 * Each model is opened once, as `m1.acceptance.test.ts` opens it, and its starting set is drawn twice by `drawForCheck`, the one
 * drawing `ifcsheet check-drawings` and the app's check both use: plain, and annotated as `--annotate` does it (dimensions, tags and
 * level marks: the starting set alone holds no drafted annotation, and annotation is where most faults are). Then the safe fixes are
 * applied to the annotated set (`fixDrawings`) and must leave no fault that still has a safe fix, make no new fault and take none back.
 *
 * The lists are in `__snapshots__/drawing-check/<model>.txt`: per drawing the sheet and fault counts, the count of each kind, then a
 * line per fault (sheet number, kind, place on the paper rounded to the millimetre, what it is about), and a line per fix applied.
 * A fault matches its pinned line when only its place moved, by at most `NEAR_MM` on each axis (`asPinned`).
 * A failure names the model and lists the lines that appeared (`+`) and the lines that are gone (`-`), each with its sheet and kind.
 *
 * An intended change: run
 *   IFCSHEET_DRAWING_CHECK_UPDATE=1 pnpm --filter @bimvoice/ifcsheet exec vitest run src/acceptance/drawing-check.acceptance.test.ts
 * read the diff of the snapshot files against the rendered sheets, and commit it. A fault is never accepted unread: a new line is a
 * new defect on paper until someone has looked at the sheet.
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { readAnnotateSpec, type AnnotateSpec } from '../annotate/spec.js';
import { resolveLanguage } from '../cli-language.js';
import { buildStandard } from '../cli-standard.js';
import { checkDrawings, countFaults, DRAWING_FAULT_KINDS, type DrawingFault } from '../drawing-check.js';
import { drawForCheck, type DrawnForCheck } from '../drawing-check-run.js';
import { fixDrawings, newFaults, type FixDrawingsResult } from '../drawing-fix.js';
import { openModel } from '../headless.js';

const here = (path: string): string => fileURLToPath(new URL(path, import.meta.url));
const WASM = here('../../../wasm/pkg/ifc-lite_bg.wasm');
const SNAPSHOT_DIR = here('./__snapshots__/drawing-check/');
const UPDATING = process.env.IFCSHEET_DRAWING_CHECK_UPDATE === '1';
const UPDATE = 'IFCSHEET_DRAWING_CHECK_UPDATE=1 pnpm --filter @bimvoice/ifcsheet exec vitest run src/acceptance/drawing-check.acceptance.test.ts';

/** The committed models of the acceptance set (`docs/guide/acceptance-set.md`); `key` names the snapshot file. */
const MODELS: { key: string; name: string; file: string }[] = [
  { key: 'AC20-FZK-Haus', name: 'AC20-FZK-Haus (ArchiCAD 20, KIT)', file: here('../../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc') },
  { key: 'bloc-p4', name: 'bloc-p4 (residential block, five storeys)', file: here('../../../../apps/viewer/public/samples/bloc-p4.ifc') },
  { key: 'federated-arch', name: 'federated arch.ifc (hand-written, two levels)', file: here('../../../../apps/viewer/src/test/fixtures/federated/arch.ifc') },
];

// As in m1.acceptance.test.ts: without the wasm bundle a local run skips with a message, and CI fails rather than pass on nothing.
const missingWasm = !existsSync(WASM) && !process.env.CI;
if (missingWasm) console.warn('[ifcsheet] skipping the drawing check acceptance set: wasm bundle not built (`pnpm build:wasm:fetch`)');

const mm = (v: number): number => Math.round(v) + 0;

/** What a fault is about, in words that do not change from run to run (a draft's id is new at each annotation, so it is left out). */
const aboutOf = (f: DrawingFault): string =>
  f.items.map((i) => (i.what === 'text' ? JSON.stringify(i.text ?? '') : `${i.shape ?? i.what}${i.part ? ` ${i.part}` : ''}`)).join(' / ');

/** One line per fault: the sheet, the kind (with its one number, where it has one), the place on the paper and what it is about. */
const faultLine = (drawing: string, f: DrawingFault): string =>
  `${drawing} ${f.sheet} ${f.kind}${f.value !== undefined ? ` ${Math.round(f.value * 10) / 10} mm` : ''} at ${mm(f.at.x)}, ${mm(f.at.y)} mm: ${aboutOf(f)}${f.safeFix ? ', safe fix' : ''}`;

/** The lines of one drawing of the set: its counts, the count of each kind in the check's own order, then the faults in the check's order. */
function drawingLines(drawing: string, sheets: number, faults: readonly DrawingFault[]): string[] {
  const counts = countFaults(faults);
  return [
    `${drawing}: ${sheets} sheets, ${counts.total} faults (${counts.errors} errors, ${counts.warnings} warnings)`,
    ...DRAWING_FAULT_KINDS.filter((k) => counts.byKind[k]).map((k) => `${drawing} count ${k} ${counts.byKind[k]}`),
    ...faults.map((f) => faultLine(drawing, f)),
  ];
}

interface Checked {
  plain: DrawingFault[];
  annotated: DrawingFault[];
  fixed: FixDrawingsResult;
  lines: string[];
}

/** Opens the model once and draws its starting set as `ifcsheet check-drawings` does (`cli-check-drawings.ts`): plain, then annotated. */
async function checkModel(m: (typeof MODELS)[number]): Promise<Checked> {
  const model = await openModel(new Uint8Array(readFileSync(m.file)), { includeFarElements: false, fileName: basename(m.file) });
  const standard = buildStandard(undefined, undefined);
  const annotate = readAnnotateSpec('all');
  if (!standard || 'error' in annotate) throw new Error(`${m.name}: no default standard or annotate spec`);
  const input = { model, modelName: basename(m.file), language: resolveLanguage({}).language, standard };
  const drawn = async (extra: { annotate?: AnnotateSpec }): Promise<DrawnForCheck> => {
    const d = await drawForCheck({ ...input, ...extra });
    if (!d) throw new Error(`${m.name}: no set: the model has no geometry to lay one out on`);
    return d;
  };
  const plainSet = await drawn({});
  const annotatedSet = await drawn({ annotate });
  const plain = checkDrawings(plainSet.sheets);
  const fixed = await fixDrawings({ drafts: annotatedSet.drafts, sheets: annotatedSet.sheets, redraw: annotatedSet.redraw });
  const lines = [
    ...drawingLines('plain', plainSet.sheets.length, plain),
    ...drawingLines('annotated', annotatedSet.sheets.length, fixed.before),
    `fixed: ${fixed.changes.length} safe fixes applied, ${fixed.reverted.length} taken back, ${fixed.after.length} faults left`,
    ...fixed.changes.map((c) => `fixed ${c.sheet} ${c.kind} ${c.do}`),
  ];
  return { plain, annotated: fixed.before, fixed, lines };
}

const snapshotFile = (key: string): string => `${SNAPSHOT_DIR}${key}.txt`;
const header = (name: string): string =>
  `# ${name}: the drafting faults of its starting set, plain and annotated, and the safe fixes (drawing-check.acceptance.test.ts).\n# Written by the test, never by hand: ${UPDATE}\n`;
/** The pinned lines; null when the model has no snapshot yet. */
// @source-text-assertion-ok reads the .txt fault snapshots this test writes (data, not source); the .ts name is only in the refresh command's text
const pinned = (key: string): string[] | null =>
  existsSync(snapshotFile(key)) ? readFileSync(snapshotFile(key), 'utf8').split('\n').filter((l) => l.trim() !== '' && !l.startsWith('#')) : null;

/** A fault line's place on the paper: ` at x, y mm:`. */
const PLACE = / at (-?\d+), (-?\d+) mm:/;

/**
 * How far a pinned fault may move on the paper and still be the same fault, mm (#1186): a change elsewhere in a drawing moves a
 * text's overlap with a cut by a millimetre, and a pinned place failed on that each time. A fault of another kind, value, sheet or
 * subject, or one that moved further, is still a change.
 */
const NEAR_MM = 2;

/** Whether `line` is the fault `pinnedLine` pins: the same line but for a place at most `NEAR_MM` away on each axis. */
function sameFault(pinnedLine: string, line: string): boolean {
  // @source-text-assertion-ok the place in a pinned fault line of the .txt snapshot (data, not source), as `pinned` reads it
  const a = PLACE.exec(pinnedLine);
  // @source-text-assertion-ok the place in a fault line this run found, no source is read
  const b = PLACE.exec(line);
  if (!a || !b || pinnedLine.replace(PLACE, ' at _:') !== line.replace(PLACE, ' at _:')) return false;
  return Math.abs(Number(a[1]) - Number(b[1])) <= NEAR_MM && Math.abs(Number(a[2]) - Number(b[2])) <= NEAR_MM;
}

/** `now`, with each line that is a pinned fault moved by at most `NEAR_MM` written as it is pinned; equal lines are matched first. */
function asPinned(before: readonly string[], now: readonly string[]): string[] {
  const left = new Map<string, number>();
  for (const l of before) left.set(l, (left.get(l) ?? 0) + 1);
  const exact = now.map((l) => {
    const n = left.get(l) ?? 0;
    if (n === 0) return false;
    left.set(l, n - 1);
    return true;
  });
  return now.map((l, i) => {
    if (exact[i]) return l;
    const near = [...left].find(([p, n]) => n > 0 && sameFault(p, l));
    if (!near) return l;
    left.set(near[0], near[1] - 1);
    return near[0];
  });
}

/** The lines of `now` that `before` does not hold (`+`) and those of `before` that `now` lost (`-`), counted: two equal lines are two faults. */
function changedLines(before: readonly string[], now: readonly string[]): string[] {
  const left = new Map<string, number>();
  for (const l of before) left.set(l, (left.get(l) ?? 0) + 1);
  const appeared: string[] = [];
  for (const l of now) {
    const n = left.get(l) ?? 0;
    if (n > 0) left.set(l, n - 1); else appeared.push(`+ ${l}`);
  }
  const gone = [...left].flatMap(([l, n]) => Array.from({ length: n }, () => `- ${l}`));
  return [...appeared, ...gone];
}

describe('a pinned fault and the same fault found again (#1186)', () => {
  const pinnedLine = 'annotated A-101 text-over-cut at 419, 141 mm: "11.40" / cut';
  const found = (place: string, sheet = 'A-101') => `annotated ${sheet} text-over-cut at ${place} mm: "11.40" / cut`;
  it('is the same fault when it moved by at most 2 mm on each axis', () => {
    expect(asPinned([pinnedLine], [found('420, 141')])).toEqual([pinnedLine]);
    expect(asPinned([pinnedLine], [found('417, 143')])).toEqual([pinnedLine]);
  });
  it('is a new fault when it moved further, or is on another sheet or about another text', () => {
    expect(changedLines([pinnedLine], asPinned([pinnedLine], [found('422, 141')]))).toHaveLength(2);
    expect(changedLines([pinnedLine], asPinned([pinnedLine], [found('420, 141', 'A-102')]))).toHaveLength(2);
    expect(changedLines([pinnedLine], asPinned([pinnedLine], [found('420, 141').replace('11.40', '11.41')]))).toHaveLength(2);
  });
  it('matches an unmoved fault first: two pinned faults one millimetre apart stay each itself', () => {
    const two = [pinnedLine, 'annotated A-101 text-over-cut at 420, 141 mm: "11.40" / cut'];
    expect(asPinned(two, [two[1], two[0]])).toEqual([two[1], two[0]]);
  });
});

describe.skipIf(missingWasm)('the drawing check on the acceptance set (#994)', () => {
  for (const m of MODELS) {
    describe(m.name, () => {
      let r: Checked;
      beforeAll(async () => { r = await checkModel(m); }, 600_000);

      it('has the faults its snapshot lists, sheet by sheet and kind by kind: none appeared, none is gone', () => {
        if (UPDATING) {
          mkdirSync(SNAPSHOT_DIR, { recursive: true });
          writeFileSync(snapshotFile(m.key), `${header(m.name)}${r.lines.join('\n')}\n`);
        }
        const before = pinned(m.key);
        if (!before) throw new Error(`${m.name}: no snapshot at ${snapshotFile(m.key)}. Write it, read it against the sheets and commit it: ${UPDATE}`);
        const now = asPinned(before, r.lines);
        expect(changedLines(before, now), `${m.name}: the drawing check's faults changed (+ appeared, - gone). Look at the sheet; if the change is intended: ${UPDATE}`).toEqual([]);
        // The same faults in another order is a change too: the check's order is part of what it promises (sheet, kind, place).
        expect(now, `${m.name}: the same faults in another order. If intended: ${UPDATE}`).toEqual(before);
      });

      it('draws something to check: the plain and the annotated set have sheets, and the annotated one has drafts', () => {
        // A drawing with no sheet or no annotation has no fault either, and a snapshot of nothing would pin nothing.
        // @source-text-assertion-ok reads the .txt fault snapshots this test writes (data, not source); the .ts name is only in the refresh command's text
        expect(r.lines[0], m.name).toMatch(/^plain: [1-9]\d* sheets, /);
        expect(r.fixed.drafts.length, `${m.name}: drafts placed by the annotation`).toBeGreaterThan(0);
      });

      it('the safe fixes leave no fault with a safe fix, make no new fault and take none back', () => {
        const place = (f: DrawingFault): string => faultLine(m.name, f);
        expect(r.fixed.reverted.map((c) => `${m.name} ${c.sheet} ${c.kind} ${c.do}`), 'fixes taken back because they made a new fault').toEqual([]);
        expect(r.fixed.after.filter((f) => f.safeFix).map(place), 'faults that still have a safe fix after the fixes').toEqual([]);
        expect(newFaults(r.fixed.before, r.fixed.after).map(place), 'faults the fixes made').toEqual([]);
        // Every fix answers a fault the first check marked as safely fixable.
        expect(r.fixed.changes.length).toBeLessThanOrEqual(r.annotated.filter((f) => f.safeFix).length);
      });
    });
  }

  it('holds a snapshot for every model of the set and no other file', () => {
    const wanted = MODELS.map((m) => `${m.key}.txt`).sort();
    // @source-text-assertion-ok reads the .txt fault snapshots this test writes (data, not source); the .ts name is only in the refresh command's text
    if (UPDATING && existsSync(SNAPSHOT_DIR)) for (const f of readdirSync(SNAPSHOT_DIR)) if (!wanted.includes(f)) unlinkSync(`${SNAPSHOT_DIR}${f}`);
    expect(existsSync(SNAPSHOT_DIR) ? readdirSync(SNAPSHOT_DIR).sort() : [], `the snapshots of the drawing check. Write them with: ${UPDATE}`).toEqual(wanted);
  });
});
