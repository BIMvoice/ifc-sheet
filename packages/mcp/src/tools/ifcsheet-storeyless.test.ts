/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The drawing-set tools on a model with no storey: a set of one plan, said in the result, where they answered "no geometry inside its storeys". */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { InMemoryModelRegistry } from '../context.js';
import type { ToolContext } from '../context.js';
import { ifcsheetGenerateSet } from './ifcsheet.js';

const WALLS = fileURLToPath(new URL('../../../ifcsheet/src/__fixtures__/walls-no-storey.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[mcp] skipping the storey-less set tests: ${missing}`);

const text = readFileSync(WALLS, 'utf8');
const context = () => ({ registry: new InMemoryModelRegistry(), config: {} }) as unknown as ToolContext;
const generate = (ifc: string) => ifcsheetGenerateSet.handler({ ifc_base64: Buffer.from(ifc).toString('base64') }, context());

describe.skipIf(missing !== null)('ifcsheet_generate_set on a model with no storey', () => {
  it('lays out one plan at mid-height and says so', async () => {
    const result = await generate(text);
    const { views } = result.structuredContent as { views: { kind: string }[] };
    expect(views.filter((v) => v.kind === 'plan')).toHaveLength(1);
    expect(JSON.stringify(result.content)).toContain('The model has no storeys: one plan is cut at mid-height (1.5 m above its lowest point).');
  }, 120_000);

  it('says once that the file is cut off and once that it has no storeys', async () => {
    const said = JSON.stringify((await generate(text.slice(0, text.lastIndexOf('ENDSEC;')))).content);
    expect(said.split('looks cut off')).toHaveLength(2);
    expect(said.split('The model has no storeys')).toHaveLength(2);
  }, 120_000);

  it('refuses a model with nothing in it to draw, and does not speak of storeys it has not', async () => {
    const empty = text.replace(/^#(48|57)=IFCWALL.*\n/gm, '').replace(/^#96=.*\n/m, '');
    await expect(generate(empty)).rejects.toThrow(/has no geometry to lay a drawing set out on\.$/);
  }, 120_000);
});
