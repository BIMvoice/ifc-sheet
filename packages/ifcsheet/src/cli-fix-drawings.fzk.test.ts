/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * `ifcsheet check-drawings --fix` on a saved project of the annotated AC20-FZK-Haus (#994): check, fix, check, as a user runs it. The
 * project holds the drafts `--annotate` makes; the fix drops the far figure's `textAt` in the file and nothing else changes.
 */

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DRAGGED_FAULTS, DRAGGED_LEFT, dragFigures } from './annotated-faults.fixture.js';
import { EXIT, run } from './cli.js';
import { generateDefaultSet } from './default-set.js';
import { DEFAULT_DRAFT_LAYER, annotateSetHeadless, openModel } from './headless.js';
import { readAnnotateSpec } from './exports/annotate.js';
import { PROJECT_FILE_FORMAT, PROJECT_FILE_VERSION } from './project-version.js';
import { sheetFormat } from './units-and-numbers.js';
import type { DrawingFault } from './drawing-check.js';

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found: run `pnpm fixtures`' : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the check-drawings --fix test: ${missing}`);

const dir = mkdtempSync(join(tmpdir(), 'cli-fix-drawings-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

interface Report { counts: { total: number; byKind: Record<string, number> }; fix?: { applied: { entity: string; do: string; message: string }[]; reverted: unknown[]; before: { total: number } }; faults: DrawingFault[] }

async function check(args: string[]): Promise<{ code: number; err: string; report: Report }> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await run(['check-drawings', FZK, ...args, '--json'], { stdout: (t) => void out.push(t), stderr: (t) => void err.push(t) });
  return { code, err: err.join(''), report: out.length > 0 ? (JSON.parse(out.join('')) as Report) : ({} as Report) };
}

describe.skipIf(missing !== null)('ifcsheet check-drawings --fix on a saved project', () => {
  const file = join(dir, 'fzk.ifclite-project.json');
  beforeAll(async () => {
    const model = await openModel(new Uint8Array(readFileSync(FZK)), {});
    const set = generateDefaultSet(model, { language: 'en' });
    if (!set) throw new Error('FZK has no drawing set');
    const done = await annotateSetHeadless({ model, set, choices: (readAnnotateSpec('all', []) as { choices: never }).choices, existing: [], locale: sheetFormat('en', undefined) });
    const doc = set.document;
    writeFileSync(file, `${JSON.stringify({ format: PROJECT_FILE_FORMAT, version: PROJECT_FILE_VERSION, name: 'FZK', views: doc.views, viewTemplates: doc.viewTemplates, titleBlock: doc.titleBlock, sheets: done.sheets, drafts: dragFigures(done.all), draftLayers: [DEFAULT_DRAFT_LAYER] }, null, 2)}\n`);
  }, 300_000);

  it('check, fix, check: the far figure is back on its line, the wall-outline fault stays, nothing new, one draft changed in the file', async () => {
    const first = await check(['--project', file]);
    expect(first.report.counts.byKind).toEqual(DRAGGED_FAULTS);
    expect(first.report.faults.map((f) => [f.kind, f.safeFix]).sort()).toEqual([['long-leader', true], ['text-over-cut', false]]);
    const bytes = readFileSync(file, 'utf8');

    const fixed = await check(['--project', file, '--fix']);
    expect(fixed.code, fixed.err).toBe(EXIT.ok);
    expect(fixed.report.fix?.applied).toHaveLength(1);
    expect(fixed.report.fix?.applied[0].do).toBe('default-figure-place');
    expect(fixed.report.fix?.reverted).toEqual([]);
    expect(fixed.report.counts.byKind).toEqual(DRAGGED_LEFT);

    const after = JSON.parse(readFileSync(file, 'utf8')) as { drafts: { id: string; shape: Record<string, unknown> }[] };
    const was = JSON.parse(bytes) as typeof after;
    const changed = after.drafts.filter((d, i) => JSON.stringify(d) !== JSON.stringify(was.drafts[i]));
    expect(changed.map((d) => d.id)).toEqual([fixed.report.fix?.applied[0].entity]);
    expect(changed[0].shape).not.toHaveProperty('textAt');

    // The saved file checks to what the fix reported, and a second --fix has nothing left to do.
    const second = await check(['--project', file]);
    expect(second.report.counts.byKind).toEqual(DRAGGED_LEFT);
    const again = await check(['--project', file, '--fix']);
    expect(again.report.fix?.applied).toEqual([]);
    expect(readFileSync(file, 'utf8')).toBe(JSON.stringify(after, null, 2) + '\n');
  }, 300_000);

  it('needs a project, and takes no --annotate with it', async () => {
    const noProject = await check(['--fix']);
    expect(noProject.code).toBe(EXIT.usage);
    expect(noProject.err).toMatch(/--fix needs a --project/);
    const annotated = await check(['--project', file, '--annotate', '--fix']);
    expect(annotated.code).toBe(EXIT.usage);
  });
});
