/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * `ifcsheet build` draws a view limited to spatial containers (#933) limited, as the app does, and no longer warns that it cannot: on
 * AC20-FZK-Haus the ground floor plan limited to the upper storey prints less than the whole plan.
 */

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { EXIT, run } from './cli.js';
import { drawingSetFromIfc } from './drawing-set-from-ifc.js';
import type { SheetGraphic } from './headless.js';
import { PROJECT_FILE_FORMAT, PROJECT_FILE_VERSION } from './project-version.js';

const printed = vi.hoisted(() => ({ sheets: [] as SheetGraphic[] }));
vi.mock('./headless.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('./headless.js')>();
  return { ...real, exportPdf: (sheets: SheetGraphic[], options?: Parameters<typeof real.exportPdf>[1]) => { printed.sheets = sheets; return real.exportPdf(sheets, options); } };
});

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found: run `pnpm fixtures`' : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the container limit test of the CLI: ${missing}`);

const dir = mkdtempSync(join(tmpdir(), 'cli-container-limit-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe.skipIf(missing !== null)('ifcsheet build of a view limited to a container', () => {
  it('prints the limited plan with less drawn than the whole one, and says nothing of the limit', async () => {
    const set = await drawingSetFromIfc(new Uint8Array(readFileSync(FZK)));
    const doc = set.document;
    const plan = doc.views.find((v) => v.name === 'Erdgeschoss')!;
    const sheet = doc.sheets.find((s) => (s.viewports ?? []).some((vp) => vp.viewId === plan.id))!;
    // The ground floor plan limited to the OTHER storey draws (almost) nothing of what the plan drew.
    const upper = doc.views.find((v) => v.kind === 'plan' && v.id !== plan.id && v.name !== 'Erdgeschoss')!;
    const upperGid = (upper as unknown as { level: { storeyGlobalIds: string[] } }).level.storeyGlobalIds[0];
    expect(upperGid).toBeTruthy();

    let n = 0;
    const buildWith = async (graphics: unknown): Promise<{ lines: number; err: string }> => {
      const views = doc.views.map((v) => (v.id === plan.id && graphics ? { ...v, graphics } : v));
      const file = join(dir, `p${n++}.ifclite-project.json`);
      writeFileSync(file, JSON.stringify({ format: PROJECT_FILE_FORMAT, version: PROJECT_FILE_VERSION, name: 'Limit', views, viewTemplates: doc.viewTemplates, titleBlock: doc.titleBlock, sheets: [sheet] }));
      const err: string[] = [];
      const code = await run(['build', FZK, '--project', file, '--out', join(dir, 'o.pdf')], { stdout: () => undefined, stderr: (t) => void err.push(t) });
      expect(code, err.join('')).toBe(EXIT.ok);
      const s = printed.sheets.find((x) => x.sheetId === sheet.id)!;
      return { lines: s.cut.length + s.lines.length, err: err.join('') };
    };

    const whole = await buildWith(undefined);
    const limited = await buildWith({ containers: { only: [upperGid] } });
    expect(whole.lines).toBeGreaterThan(0);
    expect(limited.lines).toBeLessThan(whole.lines);
    // @source-text-assertion-ok the stderr of the command, no source is read
    expect(limited.err).not.toMatch(/limited to spatial containers/);
  }, 300_000);
});
