/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** `ifcsheet check-drawings` (#994): the drafting faults on the printed sheets. The argument checks and the call; the drawing is `cli-check-drawings.ts`, the check `drawing-check.ts`. */

import { readFile, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { EXIT, type CliCommand, type CliIo } from '../cli-command.js';
import { drawnForCheck } from '../cli-check-drawings.js';
import { localeProblem } from '../cli-language.js';
import { checkDrawings, countFaults, DEFAULT_MIN_TEXT_MM, type DrawingFault } from '../drawing-check.js';
import { describeDrawingFault, describeFixChange } from '../drawing-check-words.js';
import { fixDrawings } from '../drawing-fix.js';
import { patchProjectDrafts } from '../cli-fix-drawings.js';

/** The most fault lines the plain text prints; `--json` has them all. */
const TEXT_LINES = 200;

const FAIL_ON = ['error', 'warning'] as const;

function text(file: string, faults: readonly DrawingFault[], sheets: number, language: string, io: CliIo): void {
  const counts = countFaults(faults);
  if (faults.length === 0) {
    io.stdout(`${file}: no drafting fault on ${sheets} sheet${sheets === 1 ? '' : 's'}.\n`);
    return;
  }
  io.stdout(`${file}: ${counts.total} drafting fault${counts.total === 1 ? '' : 's'} on ${sheets} sheet${sheets === 1 ? '' : 's'} (${counts.errors} error${counts.errors === 1 ? '' : 's'}, ${counts.warnings} warning${counts.warnings === 1 ? '' : 's'}).\n`);
  for (const [kind, n] of Object.entries(counts.byKind)) io.stdout(`  ${kind}: ${n}\n`);
  let sheet = '';
  for (const f of faults.slice(0, TEXT_LINES)) {
    if (f.sheet !== sheet) io.stdout(`\n${(sheet = f.sheet)}\n`);
    io.stdout(`  ${f.severity} ${f.kind} at ${f.at.x}, ${f.at.y} mm: ${describeDrawingFault(f, language)}\n`);
  }
  if (faults.length > TEXT_LINES) io.stdout(`\n${faults.length - TEXT_LINES} more: use --json for all of them.\n`);
}

export const checkDrawingsCommand: CliCommand = {
  name: 'check-drawings',
  usageRank: 250,
  usage: `  ifcsheet check-drawings <model.ifc> [--project <file>] [--annotate[=<what>]] [--fail-on <error|warning>] [--fix] [--json] [--include-far-elements] [--locale <ro|en>]`,
  helpRank: 250,
  help: `  check-drawings  The drafting faults on the printed sheets (not the model: that is check): a text over another text,
          over a dimension's line or over a cut face's outline, an annotation over the neighbouring view's drawing,
          anything outside the frame or over the title block, ticks or a level triangle without their figure, a figure far from
          its line, a text under 1.8 mm. Each is listed per sheet with its place on the paper (mm), the texts involved and its
          severity (error or warning); the ones with a safe fix say so. The sheets are drawn as build draws them (--project
          its own set, --annotate annotated first); nothing is written unless --fix (with --project) applies the safe fixes, checks
          the redrawn sheets for a new fault, takes back a fix that makes one, and saves the project file. Exit code 0 even with faults; --fail-on error (or warning)
          exits 1 when one of that severity is found. The title block values a layout cuts short are check --project's.`,
  async run(rest, values, io) {
    const badLocale = localeProblem(values.locale);
    if (badLocale) {
      io.stderr(badLocale);
      return EXIT.usage;
    }
    if (rest.length !== 1 || values.out || values.dxf || values.name || values.csv || values.detail || values.handover || values.pattern || values.template !== undefined || values.schedule !== undefined || values.ids !== undefined) {
      io.stderr('ifcsheet check-drawings takes one model, --project, --annotate, --fail-on, --fix, --json, --include-far-elements and --locale only: ifcsheet check-drawings <model.ifc> [--project <file>] [--annotate[=<what>]] [--fail-on <error|warning>] [--fix] [--json]\n');
      return EXIT.usage;
    }
    const failOn = FAIL_ON.find((s) => s === values['fail-on']);
    if (values['fail-on'] !== undefined && !failOn) {
      io.stderr(`ifcsheet check-drawings --fail-on is one of ${FAIL_ON.join(', ')}.\n`);
      return EXIT.usage;
    }
    if (values.fix && (values.project === undefined || values.annotate !== undefined)) {
      io.stderr('ifcsheet check-drawings --fix needs a --project (the drafts it changes are saved there) and takes no --annotate (annotated drafts are not in the project).\n');
      return EXIT.usage;
    }
    try {
      const drawn = await drawnForCheck({ model: rest[0], ...(values.project !== undefined ? { project: values.project } : {}), ...(values.annotate !== undefined ? { annotate: values.annotate } : {}), ...(values.locale !== undefined ? { locale: values.locale } : {}), includeFarElements: values['include-far-elements'] === true }, io);
      if (typeof drawn === 'number') return drawn;
      let faults = checkDrawings(drawn.sheets);
      let fixed: Awaited<ReturnType<typeof fixDrawings>> | undefined;
      if (values.fix && values.project !== undefined) {
        fixed = await fixDrawings({ drafts: drawn.drafts, sheets: drawn.sheets, redraw: drawn.redraw });
        if (fixed.changes.length > 0) await writeFile(values.project, patchProjectDrafts(await readFile(values.project, 'utf8'), fixed.changes), 'utf8');
        faults = fixed.after;
      }
      if (values.json) {
        const fix = fixed ? { applied: fixed.changes.map((c) => ({ ...c, message: describeFixChange(c, drawn.language) })), reverted: fixed.reverted, before: countFaults(fixed.before) } : undefined;
        io.stdout(`${JSON.stringify({ file: rest[0], ...(values.project !== undefined ? { project: values.project } : {}), sheets: drawn.sheets.length, counts: countFaults(faults), minTextMm: DEFAULT_MIN_TEXT_MM, ...(fix ? { fix } : {}), faults: faults.map((f) => ({ ...f, message: describeDrawingFault(f, drawn.language) })) }, null, 2)}\n`);
      } else {
        if (fixed) {
          io.stdout(`${values.project}: ${fixed.changes.length} safe fix${fixed.changes.length === 1 ? '' : 'es'} applied${fixed.changes.length > 0 ? ' and saved' : ''}${fixed.reverted.length > 0 ? `, ${fixed.reverted.length} taken back (they made a new fault)` : ''}; ${countFaults(fixed.before).total} fault${countFaults(fixed.before).total === 1 ? '' : 's'} before, ${countFaults(fixed.after).total} after.\n`);
          for (const c of fixed.changes) io.stdout(`  ${c.sheet} ${c.kind} ${c.entity}: ${describeFixChange(c, drawn.language)}\n`);
        }
        text(rest[0], faults, drawn.sheets.length, drawn.language, io);
      }
      return failOn && faults.some((f) => f.severity === 'error' || failOn === 'warning') ? EXIT.failed : EXIT.ok;
    } catch (error) {
      io.stderr(`ifcsheet: check-drawings of ${basename(rest[0])} failed: ${(error as Error).message}\n`);
      return EXIT.failed;
    }
  },
};
