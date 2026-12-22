/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The sections of a sheet share a ground line (Milestone 1 reprint, 2026-12-17). Each section was centred on its own
 * drawing, so FZK's A-A, which shows the roof ridge, stood 8.2 mm lower on A-301 than B-B, which does not. A section is
 * now centred on the box it is framed in (`viewCentre`), and every section of a model is framed as deep below ground.
 */

import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { dxfEntities } from './__fixtures__/dxf-text.js';
import { EXIT, run } from './cli.js';
import { viewCentre, viewExtent, type ModelExtent } from './drawing-set.js';
import type { ProjectView } from './document.js';

const section = (id: string, normal: [number, number, number], tangent: [number, number, number], at: [number, number, number]): ProjectView => ({
  id, name: id, createdAt: 0, kind: 'section',
  plane: { axis: 'front', offset: 0, flipped: false, custom: { normal, distance: normal[0] * at[0] + normal[1] * at[1] + normal[2] * at[2], pickedAt: at, tangent, bitangent: [0, 1, 0] } },
} as ProjectView);
// One across the 12 m side, one across the 30 m side.
const across = section('a', [-1, 0, 0], [0, 0, 1], [6, 1.2, -16]);
const along = section('b', [0, 0, -1], [-1, 0, 0], [-1, 1.2, -5]);

describe('a section is centred on the box it is framed in', () => {
  const extent: ModelExtent = { min: { x: 0, y: 0, z: -10 }, max: { x: 30, y: 8, z: 2 } };

  it('puts the middle of the building\'s height at the same drawing height in every section', () => {
    // A section's drawing y is the height above its plane's anchor (1.2 m): the middle of 0..8 m is 2.8.
    expect(viewCentre(across, extent)?.y).toBeCloseTo(2.8, 9);
    expect(viewCentre(along, extent)?.y).toBeCloseTo(2.8, 9);
  });

  it('puts the middle of the building across the cut at the middle of the box', () => {
    // Across: drawing x runs along z from the anchor at z = -16, so the middle z = -4 is at 12; along: x runs along -x from -1, so x = 15 is at -16.
    expect(viewCentre(across, extent)?.x).toBeCloseTo(12, 9);
    expect(viewCentre(along, extent)?.x).toBeCloseTo(-16, 9);
  });

  it('frames every section of a model on terrain as deep, so their ground lines meet', () => {
    const ground = { ...extent, ground: { min: { x: -5, z: -15 }, max: { x: 35, z: 7 }, topMin: 0, topMax: 0.5 } };
    expect(viewExtent(across, ground).h).toBeCloseTo(viewExtent(along, ground).h, 9);
    expect(viewCentre(across, ground)?.y).toBeCloseTo(viewCentre(along, ground)!.y, 9);
  });

  it('leaves elevations centred on their drawing', () => {
    expect(viewCentre({ kind: 'elevation' }, extent)).toBeNull();
  });
});

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found' : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

describe.skipIf(missing !== null)('AC20-FZK-Haus, sheet A-301', () => {
  it('stands both sections on one line and prints their titles in one row', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ifcsheet-sections-ground-'));
    dirs.push(dir);
    const code = await run(['build', FZK, '--out', join(dir, 'set.pdf'), '--dxf', join(dir, 'dxf'), '--dxf-layers', 'element'], { stdout: () => undefined, stderr: () => undefined });
    expect(code).toBe(EXIT.ok);
    const entities = dxfEntities(readFileSync(join(dir, 'dxf', 'A-301.dxf'), 'latin1'));
    // The two drawings are the two runs of x the model's polylines cover (frame, title block and titles left out).
    const drawn = entities.filter((e) => e.type === 'LWPOLYLINE' && e.points.length > 0 && /^[AS]-/.test(e.layer) && !e.layer.startsWith('A-ANNO'));
    const spans = drawn.map((e) => ({ x0: Math.min(...e.points.map((p) => p.x)), x1: Math.max(...e.points.map((p) => p.x)), y0: Math.min(...e.points.map((p) => p.y)) }))
      .sort((a, b) => a.x0 - b.x0);
    const runs: { x1: number; y0: number }[] = [];
    for (const s of spans) {
      const last = runs.at(-1);
      if (last && s.x0 <= last.x1 + 1) { last.x1 = Math.max(last.x1, s.x1); last.y0 = Math.min(last.y0, s.y0); } else runs.push({ x1: s.x1, y0: s.y0 });
    }
    expect(runs).toHaveLength(2);
    expect(runs[0].y0).toBeCloseTo(runs[1].y0, 2);
    // By element the view titles are on A-ANNO-TITL (`PLAIN_LAYERS`), not on the pen layer VIEWPORT-LABELS.
    const titles = entities.filter((e) => e.layer === 'A-ANNO-TITL' && e.type === 'TEXT');
    // Each title is its bubble's number and its text, at two heights: in one row, the two titles give two heights between them.
    expect(titles).toHaveLength(4);
    expect(new Set(titles.map((t) => t.points[0].y.toFixed(2))).size).toBe(2);
  }, 300_000);
});
