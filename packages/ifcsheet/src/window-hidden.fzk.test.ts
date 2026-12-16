/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Milestone 1 review (#557): every window of every plan read as an empty frame with a dashed line through it. Measured on FZK's
 * plans: inside each window's frame the plan drew, dashed, the edge of the floor slab below (it lies within the wall's thickness,
 * hidden by the wall under the sill) and a joint of that wall, and at 1:100 (coarse) the glazing lines were left out (#444).
 * A 1:100 plan now draws each window as its frame with one glass line along the middle, and no dashed line through it.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { generateDefaultSet } from './index.js';
import { openModel, sheetGraphics, type SheetGraphic } from './headless.js';

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found in apps/viewer/src/test/__fixtures__'
  : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch` (or `bash scripts/build-wasm.sh`)' : null;
if (missing) console.warn(`[ifcsheet] skipping the FZK-Haus plan window test: ${missing}`);

type P = { x: number; y: number };
const closed = (run: readonly P[]) => run.length >= 4 && Math.hypot(run[0].x - run[run.length - 1].x, run[0].y - run[run.length - 1].y) < 1e-9;

/** Whether `p` lies inside `ring` and more than `margin` (paper mm) from its edge. */
function wellInside(ring: readonly P[], p: P, margin: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [u, v] = [ring[i], ring[j]];
    if ((u.y > p.y) !== (v.y > p.y) && p.x < ((v.x - u.x) * (p.y - u.y)) / (v.y - u.y) + u.x) inside = !inside;
    const dx = v.x - u.x, dy = v.y - u.y, len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - u.x) * dx + (p.y - u.y) * dy) / len2));
    if (Math.hypot(p.x - (u.x + dx * t), p.y - (u.y + dy * t)) <= margin) return false;
  }
  return inside;
}

describe.skipIf(missing !== null)('a window on an FZK-Haus plan at 1:100', () => {
  let plans: SheetGraphic;

  beforeAll(async () => {
    const model = await openModel(new Uint8Array(readFileSync(FZK)));
    const set = generateDefaultSet(model, { now: Date.UTC(2026, 11, 16) });
    if (!set) throw new Error('no set: the model has no extent');
    plans = (await sheetGraphics(set, model, { dxf: { byElement: true } })).find((s) => s.number === 'A-101')!;
  }, 300_000);

  const windowPens = () => plans.pens.filter((p) => p.layer === 'SYMBOLS' && p.ifcType === 'IfcWindow');
  const frames = () => windowPens().flatMap((p) => p.runs.filter(closed));

  it('is its frame with one glass line along the middle', () => {
    expect(frames().length).toBeGreaterThan(5);
    for (const frame of frames()) {
      const glass = windowPens().flatMap((p) => p.runs).filter((r) => r.length === 2 && wellInside(frame, { x: (r[0].x + r[1].x) / 2, y: (r[0].y + r[1].y) / 2 }, 0.05));
      expect(glass, `the window at ${frame[0].x.toFixed(1)}, ${frame[0].y.toFixed(1)}`).toHaveLength(1);
    }
  });

  it('has no dashed line of the drawing through it', () => {
    const dashed = plans.pens.filter((p) => p.dash && p.layer !== 'SYMBOLS').flatMap((p) => p.runs);
    expect(dashed.length, 'the plans still draw dashed lines elsewhere').toBeGreaterThan(0);
    const through: string[] = [];
    for (const frame of frames()) {
      for (const run of dashed) {
        for (let i = 0; i + 1 < run.length; i++) {
          for (const t of [0.25, 0.5, 0.75]) {
            const p = { x: run[i].x + (run[i + 1].x - run[i].x) * t, y: run[i].y + (run[i + 1].y - run[i].y) * t };
            if (wellInside(frame, p, 0.05)) through.push(`${p.x.toFixed(2)}, ${p.y.toFixed(2)}`);
          }
        }
      }
    }
    expect(through).toEqual([]);
  });
});
