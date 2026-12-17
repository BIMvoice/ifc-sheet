/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * `ifcsheet build --project p --label-preset <name>` through `run` on AC20-FZK-Haus (#1076): a label preset of the project
 * labels every element of the plans its groups match, as LABELALL does in the app, and the labels are on the sheets the PDF
 * prints. A wildcard in a condition widens it, a model condition reads the model's file name; an unknown preset or a missing --project is a usage error.
 */

import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { EXIT, run } from './cli.js';
import type { SheetGraphic } from './headless.js';

const printed = vi.hoisted(() => ({ sheets: [] as SheetGraphic[] }));
vi.mock('./headless.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('./headless.js')>();
  return { ...real, exportPdf: (sheets: SheetGraphic[], options?: Parameters<typeof real.exportPdf>[1]) => { printed.sheets = sheets; return real.exportPdf(sheets, options); } };
});

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found: run `pnpm fixtures`' : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the --label-preset test of the CLI: ${missing}`);

const dir = mkdtempSync(join(tmpdir(), 'cli-label-preset-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** A project with one label type, `Element mark` (`P:` and the element's name), and the presets `Exact` (class IfcWall) and `Wild` (class IfcW*: walls and windows). */
const project = join(dir, 'haus.ifcsheet');
writeFileSync(project, JSON.stringify({
  format: 'ifclite-project', version: 1, name: 'Haus',
  annotationTypes: [{ id: 'at-mark', name: 'Element mark', tool: 'label', label: { template: 'P:{Name}', missing: 'question' } }],
  labelPresets: [
    { id: 'p1', name: 'Exact', groups: [{ labelType: 'Element mark', filters: [{ by: 'class', value: 'IfcWall' }] }] },
    { id: 'p2', name: 'Wild', groups: [{ labelType: 'Element mark', filters: [{ by: 'class', value: 'IfcW*' }] }] },
    { id: 'p4', name: 'Haus walls', groups: [{ labelType: 'Element mark', filters: [{ by: 'class', value: 'IfcWall' }, { by: 'model', value: 'AC20-FZK-*' }] }] },
    { id: 'p5', name: 'Other model', groups: [{ labelType: 'Element mark', filters: [{ by: 'class', value: 'IfcWall' }, { by: 'model', value: 'ARK' }] }] },
    { id: 'p3', name: 'Ghost', groups: [{ labelType: 'No such type', filters: [{ by: 'class', value: 'IfcWall' }] }] },
  ],
}));

interface Built { code: number; labels: number; said: number; stderr: string }
let n = 0;
async function build(...extra: string[]): Promise<Built> {
  const err: string[] = [];
  printed.sheets = [];
  const code = await run(['build', FZK, '--out', join(dir, `set-${++n}.pdf`), ...extra], { stdout: () => undefined, stderr: (t) => void err.push(t) });
  const stderr = err.join('');
  const said = Number(stderr.match(/label preset .+?: (\d+) labels placed/)?.[1] ?? NaN);
  return { code, labels: printed.sheets.flatMap((s) => s.texts.filter((t) => t.text.startsWith('P:'))).length, said, stderr };
}

describe.skipIf(missing !== null)('ifcsheet build --label-preset on AC20-FZK-Haus (#1076)', () => {
  it('labels the walls a preset matches on the plans, prints them, and says how many', async () => {
    const plain = await build('--project', project);
    const exact = await build('--project', project, '--label-preset', 'exact');
    expect(exact.code, exact.stderr).toBe(EXIT.ok);
    expect(plain.labels).toBe(0);
    expect(exact.said).toBeGreaterThan(0);
    expect(exact.labels).toBeGreaterThanOrEqual(exact.said);
  }, 300_000);

  it('a wildcard widens the condition: IfcW* labels the windows as well as the walls', async () => {
    const exact = await build('--project', project, '--label-preset', 'Exact');
    const wild = await build('--project', project, '--label-preset', 'Wild');
    expect(wild.code, wild.stderr).toBe(EXIT.ok);
    expect(wild.said).toBeGreaterThan(exact.said);
    expect(wild.labels).toBeGreaterThan(exact.labels);
  }, 300_000);

  it('runs beside --annotate: the preset\'s labels come with TAGALL\'s tags', async () => {
    const both = await build('--project', project, '--annotate=tag', '--label-preset', 'Exact');
    expect(both.code, both.stderr).toBe(EXIT.ok);
    expect(both.said).toBeGreaterThan(0);
    expect(both.stderr).toMatch(/tagall \+\d+/);
  }, 300_000);

  it('a model condition reads the model\'s file name: AC20-FZK-* takes the walls, another model none', async () => {
    const exact = await build('--project', project, '--label-preset', 'Exact');
    const haus = await build('--project', project, '--label-preset', 'Haus walls');
    const other = await build('--project', project, '--label-preset', 'Other model');
    expect(haus.said).toBe(exact.said);
    expect(other.said).toBe(0);
  }, 300_000);

  it('says which label types a preset names that the project lacks, and labels nothing for them', async () => {
    const ghost = await build('--project', project, '--label-preset', 'Ghost');
    expect(ghost.code, ghost.stderr).toBe(EXIT.ok);
    expect(ghost.stderr).toMatch(/names label types the project does not have: No such type/);
    expect(ghost.said).toBe(0);
  }, 300_000);

  it('refuses a preset the project does not have, and --label-preset without --project', async () => {
    const unknown = await build('--project', project, '--label-preset', 'Nope');
    expect(unknown.code).toBe(EXIT.usage);
    expect(unknown.stderr).toMatch(/no label preset "Nope"; it has "Exact", "Wild", "Haus walls", "Other model", "Ghost"/);
    const alone = await build('--label-preset', 'Exact');
    expect(alone.code).toBe(EXIT.usage);
    expect(alone.stderr).toMatch(/needs --project/);
  }, 60_000);
});
