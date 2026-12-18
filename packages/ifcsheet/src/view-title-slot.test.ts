/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A view's title stays within its viewport's frame. The federated pair's A-301: Section A-A draws a single wall at the right of a
 * frame as wide as the building, its title started under that wall and ran over the title of Section B-B beside it.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { generateDefaultSet } from './index.js';
import { openModel, sheetGraphics, type SheetGraphic } from './headless.js';
import { textWidthEm } from './text-width.js';
import { numberWidth, viewTitleLayout } from './view-title.js';

describe('a title within its viewport\'s frame', () => {
  const text = 'Section A-A  1:50';
  const long = numberWidth('1', 3.5) + 2 + textWidthEm(text) * 3.5;

  it('starts under its drawing when it ends within the frame', () => {
    const at = viewTitleLayout({ x: 10, y: 20, w: 100, h: 50 }, 3.5, '1', { text, marks: [], slot: { x: 10, w: 120 } });
    expect(at.number?.ring.x).toBe(10);
  });

  it('moves left to end at the frame\'s right edge when the drawing is narrow and at the frame\'s right', () => {
    const at = viewTitleLayout({ x: 125, y: 20, w: 4, h: 50 }, 3.5, '1', { text, marks: [], slot: { x: 10, w: 120 } });
    expect(at.number!.ring.x + long).toBeCloseTo(130, 6);
    expect(at.textX).toBeCloseTo(130 - textWidthEm(text) * 3.5, 6);
  });

  it('never further left than the frame\'s left edge', () => {
    const at = viewTitleLayout({ x: 12, y: 20, w: 4, h: 50 }, 3.5, '1', { text, marks: [], slot: { x: 10, w: 20 } });
    expect(at.number?.ring.x).toBe(10);
  });
});

const ARCH = fileURLToPath(new URL('../../../apps/viewer/src/test/fixtures/federated/arch.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(ARCH) ? 'federated/arch.ifc not found' : !existsSync(WASM) && !process.env.CI ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the federated pair's section titles test: ${missing}`);

describe.skipIf(missing !== null)('the federated pair\'s section titles do not overlap', () => {
  let sheet: SheetGraphic;
  beforeAll(async () => {
    const model = await openModel(new Uint8Array(readFileSync(ARCH)));
    const set = generateDefaultSet(model)!;
    sheet = (await sheetGraphics(set, model)).find((s) => s.number === 'A-301')!;
  }, 120_000);

  it('Section A-A\'s title ends before Section B-B\'s ring starts', () => {
    const title = (name: string) => sheet.texts.find((t) => t.layer === 'VIEWPORT-LABELS' && t.text.startsWith(name))!;
    const a = title('Section A-A');
    const b = title('Section B-B');
    const ringOfB = sheet.texts.find((t) => t.layer === 'VIEWPORT-LABELS' && t.bold && t.text === '2' && Math.abs(t.at.y - b.at.y) < 1)!;
    const endOfA = a.at.x + textWidthEm(a.text) * a.size;
    expect(endOfA).toBeLessThan(ringOfB.at.x - numberWidth('2', 3.5) / 2);
  });
});
