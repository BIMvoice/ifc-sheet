/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * `sheetGraphics` lets a view's drawing go once the last sheet that draws it is made, so a large set does not hold every
 * view's drawing until the set is done. What that must not break: a view drawn on two sheets, the second far from the
 * first, is drawn the same on both.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import type { ProjectSheet } from './document.js';
import { generateDefaultSet, type DefaultSet } from './index.js';
import { openModel, sheetGraphics, type OpenedModel, type SheetGraphic } from './headless.js';
import { lastSheetOfViews } from './set-sheets.js';

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found in apps/viewer/src/test/__fixtures__'
  : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch` (or `bash scripts/build-wasm.sh`)' : null;
if (missing) console.warn(`[ifcsheet] skipping the FZK-Haus sheet release test: ${missing}`);

const sheet = (id: string, viewIds: string[]): ProjectSheet => ({ id, viewports: viewIds.map((viewId, i) => ({ id: `${id}-${i}`, viewId })) } as unknown as ProjectSheet);

describe('the last sheet that draws each view', () => {
  it('is the last sheet with a viewport on it, however many sheets come between', () => {
    const last = lastSheetOfViews([sheet('a', ['plan', 'south']), sheet('b', ['north']), sheet('c', []), sheet('d', ['plan', 'plan'])]);
    expect([...last.entries()].sort()).toEqual([['north', 1], ['plan', 3], ['south', 0]]);
  });

  it('is none for a set without viewports', () => {
    expect(lastSheetOfViews([sheet('a', []), { id: 'b' } as ProjectSheet]).size).toBe(0);
  });
});

/** What a sheet draws of its viewports' drawings: the same for one view on two sheets. */
const drawn = (g: SheetGraphic) => ({ pens: g.pens, cut: g.cut, lines: g.lines, fills: g.fills, viewports: g.viewports, underlays: g.underlays });

describe.skipIf(missing !== null)('a view on two sheets of AC20-FZK-Haus', () => {
  let model: OpenedModel;
  let set: DefaultSet;

  beforeAll(async () => {
    model = await openModel(new Uint8Array(readFileSync(FZK)));
    const made = generateDefaultSet(model, { now: Date.UTC(2026, 9, 21) });
    if (!made) throw new Error('no set: the model has no extent');
    set = made;
  }, 300_000);

  it('is drawn whole on the later sheet too, after every sheet between was made', async () => {
    const { sheets } = set.document;
    expect(sheets.length).toBeGreaterThan(1);
    // The first sheet's views again at the end of the set, after the sheets that draw the others.
    const again: ProjectSheet = { ...sheets[0], id: `${sheets[0].id}-again`, number: 'A-999' };
    const graphics = await sheetGraphics({ ...set, document: { ...set.document, sheets: [...sheets, again] } }, model);
    const first = graphics[0], last = graphics[graphics.length - 1];
    expect(first.pens.some((p) => p.runs.length > 0 || p.regions.length > 0)).toBe(true);
    expect(drawn(last)).toEqual(drawn(first));
  }, 300_000);

  it('draws every sheet as the set without the copy does', async () => {
    const alone = await sheetGraphics(set, model);
    const withCopy = await sheetGraphics({ ...set, document: { ...set.document, sheets: [...set.document.sheets, { ...set.document.sheets[0], id: 'copy', number: 'A-999' }] } }, model);
    expect(withCopy.slice(0, alone.length).map(drawn)).toEqual(alone.map(drawn));
  }, 300_000);
});
