/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A set that fits its paper, on the models in the repository: the starting set of each, drawn as `ifcsheet build` draws it, prints nothing
 * past the frame line, nothing over the title block and no annotation of one drawing over the drawing beside it. The drawing check
 * (`checkDrawings`, #994) is the measure, read through `ifcsheet check-drawings --json`, so what is checked is what prints.
 *
 * The layout that has to hold this is in three steps, each on the one before: the paper, the split and the scale chosen on the building's
 * extent (`setLayout`, `buildDrawingSet`), the plans' slots sized to what they draw (`withPlanSlots`), and, annotated, the drawings moved
 * apart and the paper chosen again with the annotation counted (`sheetsWithAnnotationRoom`). AC20-FZK-Haus and bloc-p4 annotated are held
 * kind by kind in `cli-check-drawings.fzk.test.ts`; here they are held plain, and IfcOpenHouse both ways.
 *
 * A failure names the model, the sheet and the kind with its place on the paper, so a run on a changed layout says which sheet to look at.
 */

import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { EXIT, run } from './cli.js';
import type { DrawingFault, DrawingFaultKind } from './drawing-check.js';

const here = (path: string): string => fileURLToPath(new URL(path, import.meta.url));
const WASM = here('../../wasm/pkg/ifc-lite_bg.wasm');

/** The faults that say a sheet does not fit its paper. */
const FIT_KINDS: readonly DrawingFaultKind[] = ['outside-frame', 'over-title-block', 'over-neighbour-drawing'];

const MODELS: { name: string; file: string; annotated: boolean }[] = [
  { name: 'AC20-FZK-Haus', file: here('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc'), annotated: false },
  { name: 'bloc-p4', file: here('../../../apps/viewer/public/samples/bloc-p4.ifc'), annotated: false },
  { name: 'IfcOpenHouse', file: here('../../../apps/viewer/src/test/__fixtures__/IfcOpenHouse_IFC4.ifc'), annotated: true },
];

const missing = !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : MODELS.find((m) => !existsSync(m.file))?.file ?? null;
if (missing) console.warn(`[ifcsheet] skipping the set-fits-paper test: ${missing}`);

interface Report { sheets: number; faults: DrawingFault[] }

async function check(file: string, extra: string[]): Promise<Report> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await run(['check-drawings', file, '--json', ...extra], { stdout: (t) => void out.push(t), stderr: (t) => void err.push(t) });
  expect(code, err.join('')).toBe(EXIT.ok);
  return JSON.parse(out.join('')) as Report;
}

/** One line per fault of fit: the sheet, the kind and where on the paper, mm. */
const misfits = (report: Report): string[] =>
  report.faults.filter((f) => FIT_KINDS.includes(f.kind)).map((f) => `${f.sheet} ${f.kind} at ${f.at.x}, ${f.at.y}`);

describe.skipIf(missing !== null)('the starting set of a model in the repository fits its paper', () => {
  for (const { name, file, annotated } of MODELS) {
    it(`${name}: nothing past the frame, over the title block or over the drawing beside it`, async () => {
      const t = performance.now();
      const report = await check(file, []);
      // The time and the worker's peak memory go to the log: bloc-p4 once took 911 s here, when the machine slept in the
      // middle of the run (2026-12-21, see two-models-one-process.models.test.ts); a slow run then comes with its numbers.
      console.log(`[ifcsheet] ${name} drawn and checked in ${Math.round(performance.now() - t)} ms, peak memory ${Math.round(process.resourceUsage().maxRSS / 1024)} MB`);
      expect(report.sheets).toBeGreaterThan(0);
      expect(misfits(report), name).toEqual([]);
    }, 300_000);

    it.skipIf(!annotated)(`${name}, annotated: the same`, async () => {
      const report = await check(file, ['--annotate']);
      expect(report.sheets).toBeGreaterThan(0);
      expect(misfits(report), `${name} annotated`).toEqual([]);
    }, 300_000);
  }
});
