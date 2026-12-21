/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The drawing-quality gate (#994). Each committed model's starting set is drawn and annotated as `ifcsheet check-drawings --annotate`
 * does it (`drawnForCheck`, every annotate command), the drawing check (`checkDrawings`) lists its drafting faults, and their counts
 * per sheet and kind are compared with the accepted ones in `benchmark/quality/<model>.json`. A count may only fall:
 * - a count that rises fails, naming the sheet, the kind and the place on the paper of each such fault;
 * - a count that falls, or a changed list of sheets, fails asking for `pnpm --filter @bimvoice/ifcsheet quality:update`, which
 *   rewrites the files (commit the diff). The update refuses a rise unless `IFCSHEET_QUALITY_ALLOW_RISE=1` is set too.
 *
 * It runs with the package's tests, so in CI in the Package tests job, which has the wasm build. Without the wasm bundle it skips
 * locally with a reason and fails in CI, so the gate cannot go absent unseen. The counts are per sheet number: a renumbered sheet
 * reads as one sheet gone and one added.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { drawnForCheck } from './cli-check-drawings.js';
import { checkDrawings } from './drawing-check.js';
import { describeDrawingFault } from './drawing-check-words.js';
import { compareQuality, mayRecord, qualityCounts, qualityMessage, QUALITY_UPDATE, sameQuality, type FaultPlace, type QualityBaseline } from '../test-support/drawing-quality-ratchet.js';

const here = (path: string): string => fileURLToPath(new URL(path, import.meta.url));
const ACCEPTED = here('../benchmark/quality/');
const UPDATE = process.env.IFCSHEET_QUALITY_UPDATE === '1';
const ALLOW_RISE = process.env.IFCSHEET_QUALITY_ALLOW_RISE === '1';
const WASM = here('../../wasm/pkg/ifc-lite_bg.wasm');

/** The committed models, by the name of their baseline file. One file per model, so two pull requests rarely meet in one. */
const MODELS: Record<string, string> = {
  'ac20-fzk-haus': here('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc'),
  'bloc-p4': here('../../../apps/viewer/public/samples/bloc-p4.ifc'),
  'ifcopenhouse-ifc4': here('../../../apps/viewer/src/test/__fixtures__/IfcOpenHouse_IFC4.ifc'),
};

const NOTE = `The drafting faults of this model's annotated starting set, per sheet and kind (#994). Written by \`${QUALITY_UPDATE}\`; never edit by hand. A count may only fall.`;

const noWasm = !existsSync(WASM) && !process.env.CI;
if (noWasm) console.warn('[ifcsheet] skipping the drawing-quality gate: wasm bundle not built (`pnpm build:wasm:fetch`)');

describe.skipIf(noWasm)('drawing quality: the drafting faults of the annotated starting sets may only fall (#994)', () => {
  for (const [name, file] of Object.entries(MODELS)) {
    it(`${name}: no sheet has more faults of a kind than accepted`, async () => {
      const said: string[] = [];
      const drawn = await drawnForCheck({ model: file, annotate: 'all', locale: 'en', includeFarElements: false }, { stdout: () => undefined, stderr: (t) => void said.push(t) });
      if (typeof drawn === 'number') throw new Error(`${name}: the set could not be drawn: ${said.join('').trim()}`);
      const faults: FaultPlace[] = checkDrawings(drawn.sheets).map((f) => ({ sheet: f.sheet, kind: f.kind, at: f.at, message: describeDrawingFault(f, drawn.language) }));
      const now = qualityCounts(drawn.sheets.map((s) => s.number), faults);

      const path = `${ACCEPTED}${name}.json`;
      const baseline = existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as QualityBaseline) : undefined;
      const recorded = baseline !== undefined && baseline.placeholder !== true;
      const diff = compareQuality(recorded && baseline ? baseline.sheets : {}, now, faults);

      if (UPDATE) {
        if (!mayRecord(diff, recorded, ALLOW_RISE)) expect.fail([...qualityMessage(name, diff), '  Nothing was written.'].join('\n'));
        mkdirSync(ACCEPTED, { recursive: true });
        writeFileSync(path, `${JSON.stringify({ note: NOTE, sheets: now } satisfies QualityBaseline, null, 2)}\n`);
        return;
      }
      if (!recorded) expect.fail(`${name}: no recorded baseline at benchmark/quality/${name}.json. Run \`${QUALITY_UPDATE}\` and commit it.`);
      if (!sameQuality(diff)) expect.fail(qualityMessage(name, diff).join('\n'));
    }, 300_000);
  }
});
