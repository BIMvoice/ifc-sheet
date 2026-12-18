/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Two plans side by side keep room between them for the section and elevation marks outside their buildings. On the federated pair's
 * and bloc P+4's A-101 the section ends of one plan and the next met across the 25 mm gap: "2 / A-301 2 / A-301".
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import type { ProjectView } from './document.js';
import { drawingArea, placeViewports } from './drawing-set.js';
import { GAP_MM, PLAN_MARK_ROOM_MM } from './row-fit.js';
import { generateDefaultSet } from './index.js';
import { openModel, sheetGraphics, type SheetGraphic } from './headless.js';
import { textWidthEm } from './text-width.js';

const plan = (id: string): ProjectView => ({ id, name: id, kind: 'plan', createdAt: 0, level: { name: id, elevation: 0, storeyGlobalIds: [] }, cutHeight: 1.2 }) as ProjectView;
const elevation = (id: string): ProjectView => ({ id, name: id, kind: 'elevation', createdAt: 0, direction: 'south' }) as ProjectView;
const edges = (vp: { x: number }, w: number, scale: number) => ({ left: vp.x - (w * 1000) / scale / 2, right: vp.x + (w * 1000) / scale / 2 });

describe('room for a plan\'s marks in a row', () => {
  it('puts two plans the gap and both plans\' mark room apart when the paper has it', () => {
    const [a, b] = placeViewports([plan('a'), plan('b')], [{ w: 10, h: 8 }, { w: 10, h: 8 }], 100, 'A2');
    expect(edges(b, 10, 100).left - edges(a, 10, 100).right).toBeCloseTo(GAP_MM + 2 * PLAN_MARK_ROOM_MM, 6);
  });

  it('keeps elevations the plain gap apart', () => {
    const [a, b] = placeViewports([elevation('a'), elevation('b')], [{ w: 10, h: 8 }, { w: 10, h: 8 }], 100, 'A2');
    expect(edges(b, 10, 100).left - edges(a, 10, 100).right).toBeCloseTo(GAP_MM, 6);
  });

  it('lays plans out as before when the room would not fit the paper', () => {
    // Two plans that fill the row with its three gaps, with 2 mm to spare: less than the room would take.
    const w = (drawingArea('A2').w - 3 * GAP_MM - 2) / 2 / 10;
    const [a, b] = placeViewports([plan('a'), plan('b')], [{ w, h: 8 }, { w, h: 8 }], 100, 'A2');
    expect(edges(b, w, 100).left - edges(a, w, 100).right).toBeCloseTo(GAP_MM, 6);
  });
});

const ARCH = fileURLToPath(new URL('../../../apps/viewer/src/test/fixtures/federated/arch.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(ARCH) ? 'federated/arch.ifc not found' : !existsSync(WASM) && !process.env.CI ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the federated pair's plan marks test: ${missing}`);

describe.skipIf(missing !== null)('the federated pair\'s A-101: the section ends of its two plans stand apart', () => {
  let sheet: SheetGraphic;
  beforeAll(async () => {
    const model = await openModel(new Uint8Array(readFileSync(ARCH)));
    sheet = (await sheetGraphics(generateDefaultSet(model)!, model)).find((s) => s.number === 'A-101')!;
  }, 120_000);

  it('no two "n / A-301" references stand closer than 3 mm', () => {
    const refs = sheet.texts.filter((t) => /^\d+ \/ A-301$/.test(t.text)).map((t) => {
      const w = textWidthEm(t.text) * t.size;
      const x0 = t.align === 'center' ? t.at.x - w / 2 : t.align === 'right' ? t.at.x - w : t.at.x;
      return { x0, x1: x0 + w, y: t.at.y, size: t.size };
    });
    expect(refs.length).toBeGreaterThan(2);
    for (const [i, a] of refs.entries()) for (const b of refs.slice(i + 1)) {
      if (Math.abs(a.y - b.y) > a.size) continue;
      expect(Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), `${a.x0.toFixed(1)}..${a.x1.toFixed(1)} and ${b.x0.toFixed(1)}..${b.x1.toFixed(1)}`).toBeLessThan(-3);
    }
  });
});
