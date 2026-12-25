/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * `ifcsheet check-drawings --annotate` on AC20-FZK-Haus and bloc-p4 (#994). The lists were read against the rendered sheets: every fault
 * below is on the paper (a figure with a line of another dimension through it, a room label over a wall's outline, a figure 22 mm from its
 * line), and what the render shows that the list does not hold is said in the PR, not pinned here.
 */

import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { EXIT, run } from './cli.js';
import type { DrawingFault } from './drawing-check.js';

const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const MODELS = [
  { name: 'AC20-FZK-Haus', file: fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url)), sheets: 4, counts: {}, bySheet: {} },
  // FZK had a text-over-cut too: "11.40" stood on the attic's roof wall, because `--annotate` did not give DIMALL the drawing's lines. And a long-leader:
  // the "7.11" far along its line is back on it since a room's name steps aside for a dimension (`room-labels.ts`).
  { name: 'bloc-p4', file: fileURLToPath(new URL('../../../apps/viewer/public/samples/bloc-p4.ifc', import.meta.url)), sheets: 6, counts: {}, bySheet: {} },
  // bloc-p4 had 8 text-over-cut on A-301: the section's room tags lay over cut walls and slabs, because TAGALL on a section knew no cut (#994 follow-up).
];
const missing = !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the check-drawings test: ${missing}`);

interface Report { sheets: number; counts: { total: number; errors: number; warnings: number; byKind: Record<string, number> }; faults: (DrawingFault & { message: string })[] }

async function check(file: string, extra: string[] = []): Promise<{ code: number; out: string; report: Report }> {
  const out: string[] = [];
  const code = await run(['check-drawings', file, '--annotate', '--json', ...extra], { stdout: (t) => void out.push(t), stderr: () => undefined });
  return { code, out: out.join(''), report: code === EXIT.ok || code === EXIT.failed ? (JSON.parse(out.join('') || '{}') as Report) : ({} as Report) };
}

describe.skipIf(missing !== null)('ifcsheet check-drawings on the annotated sample models', () => {
  for (const { name, file, sheets, counts, bySheet } of MODELS) {
    describe(name, () => {
      let first: Awaited<ReturnType<typeof check>>;
      beforeAll(async () => { first = await check(file); }, 300_000);

      it('lists the faults by kind and by sheet, with their place on the paper, and exits 0 with faults', () => {
        expect(first.code).toBe(EXIT.ok);
        expect(first.report.sheets).toBe(sheets);
        expect(first.report.counts.byKind).toEqual(counts);
        const per: Record<string, number> = {};
        for (const f of first.report.faults) per[f.sheet] = (per[f.sheet] ?? 0) + 1;
        expect(per).toEqual(bySheet);
        for (const f of first.report.faults) {
          expect(f.safeFix).toBe(false);
          expect(f.at.x).toBeGreaterThan(0);
          expect(f.items.length).toBeGreaterThan(0);
          expect(f.message.length).toBeGreaterThan(10);
          // Every fault names the drafted entity it is about, where one printed it.
          if (f.kind !== 'text-over-cut') expect(f.items[0].entity).toMatch(/^draft-/);
        }
      });

      it('lists the same faults in the same order on a second run, and --fail-on error exits 1 only for an error', async () => {
        const again = await check(file);
        // The ids of the drafts made by --annotate are new at each run; their places and order are not.
        const bare = (text: string) => text.replace(/(draft|view|sheet)-[0-9a-f]{8}-[0-9a-f-]{27}/g, '$1-id');
        expect(bare(again.out)).toBe(bare(first.out));
        const errors = first.report.counts.errors;
        expect((await check(file, ['--fail-on', 'error'])).code).toBe(errors > 0 ? EXIT.failed : EXIT.ok);
        expect((await check(file, ['--fail-on', 'warning'])).code).toBe(first.report.counts.warnings > 0 ? EXIT.failed : EXIT.ok);
      }, 300_000);
    });
  }
});
