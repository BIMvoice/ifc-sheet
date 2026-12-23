/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A model of one small element is drawn at 1:5, 1:10 or 1:20, where its set began at 1:50 and a washbasin was a speck whose titles ran into
 * each other. A building keeps its scales, however narrow one side of it is.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildDrawingSet, drawingArea, placeViewports, scaleOn, withViewHung, type ModelExtent } from './drawing-set.js';
import type { ProjectSheet, ProjectView } from './document.js';
import { generateDefaultSet } from './index.js';
import { openModel, sheetGraphics } from './headless.js';
import { sheetScaleReason } from './scale-reason.js';
import { isSmallModel } from './small-model.js';
import { scaleBarShapes, scaleBarTicks } from './scale-bar.js';
import { textWidthEm } from './text-width.js';
import { barMarkAt, barSize } from './viewport-marks.js';

const box = (x: number, y: number, z: number): ModelExtent => ({ min: { x: 0, y: 0, z: 0 }, max: { x, y, z } });
const elevation = (direction: string, name = `${direction} Elevation`): ProjectView => ({ id: direction, name, createdAt: 0, kind: 'elevation', direction, planeOffset: 0 }) as ProjectView;
const plan = { id: 'plan', name: 'Plan', createdAt: 0, kind: 'plan', level: { name: 'Plan', elevation: 0, storeyGlobalIds: [] }, cutHeight: 0.1 } as unknown as ProjectView;
const views = [plan, ...['south', 'north', 'east', 'west'].map((d) => elevation(d))];
const scalesOf = (sheets: readonly ProjectSheet[]) => sheets.map((s) => [...new Set((s.viewports ?? []).map((vp) => vp.scale))]);

describe('the scales of a small model', () => {
  it('a washbasin 0.6 m wide: the plan at 1:5, the elevations in pairs at 1:10, on the paper it had', () => {
    const sheets = buildDrawingSet({ views, extent: box(0.6, 0.2, 0.5) });
    expect(scalesOf(sheets)).toEqual([[5], [10], [10]]);
    expect(sheets.map((s) => s.paper)).toEqual(['A3', 'A3', 'A3']);
  });

  it('a piece 2 m long: 1:10 and 1:20', () => {
    expect(scalesOf(buildDrawingSet({ views, extent: box(2, 0.3, 0.3) }))).toEqual([[10], [20], [20]]);
  });

  it('a piece exactly 2 m long is small far from the origin too, where its length is 2.0000001', () => {
    expect(isSmallModel({ min: { x: 1234.5678, y: 0, z: 0 }, max: { x: 1236.5678001, y: 1, z: 1 } })).toBe(true);
  });

  it('a model with one side over 2 m keeps the scales it had, a column, a narrow booth and a house alike', () => {
    for (const extent of [box(0.3, 3, 0.3), box(1.5, 2.5, 1.5), box(2.01, 1, 1), box(10, 6, 12)]) {
      expect(isSmallModel(extent)).toBe(false);
      expect(scalesOf(buildDrawingSet({ views, extent })).flat().every((s) => s >= 50)).toBe(true);
    }
  });

  it('a view hung later, a sheet laid out again and the reason given for a scale answer as the set did', () => {
    const extent = box(0.6, 0.2, 0.5);
    const sheets = buildDrawingSet({ views: views.slice(0, 2), extent });
    const hung = withViewHung(sheets, views, views[2], extent)!.sheets;
    expect(scalesOf(hung)).toEqual([[5], [10]]);
    expect(scaleOn([{ w: 0.6, h: 0.5 }], 'A3', undefined, extent)).toBe(5);
    expect(sheetScaleReason(hung[1], views, extent)?.reason).toEqual({ key: 'wall.reason.fits', params: { scale: 10, paper: 'A3' } });
  });
});

describe('the titles of two small drawings on one sheet', () => {
  const place = (names: [string, string], w: number, scale: number) => placeViewports([elevation('south', names[0]), elevation('north', names[1])], [{ w, h: 0.1 }, { w, h: 0.1 }], scale, 'A3').map((vp) => vp.x);

  it('a drawing narrower than its title leaves the title its length', () => {
    const [a, b] = place(['South Elevation', 'North Elevation'], 0.05, 5);
    expect(b - a).toBeGreaterThan(textWidthEm('South Elevation  1:5') * 3.5 + 6.5);
    expect(place(['Fațada principală dinspre stradă', 'N'], 0.05, 5)[1] - a).toBeGreaterThan(b - a);
  });

  it('a drawing wider than its title stands where it stood: 25 mm from the next', () => {
    const [a, b] = place(['South Elevation', 'North Elevation'], 0.5, 5);
    expect(b - a).toBeCloseTo(100 + 25, 6);
  });

  it('titles too long for the sheet do not push the drawings off it', () => {
    const area = drawingArea('A3');
    for (const x of place(['x'.repeat(400), 'y'], 0.05, 5)) expect(x > area.x && x < area.x + area.w).toBe(true);
  });
});

describe('the scale bars at 1:5, 1:10 and 1:20', () => {
  it.each([[5, 0.25], [10, 0.5], [20, 1]])('at 1:%i a viewport\'s bar measures what its figures say', (scale, half) => {
    const size = barSize(scale, 'en')!;
    expect(size.halfM).toBe(half);
    const bar = barMarkAt(0, 50, size.halfM, scale, 'en');
    expect(bar.texts.map((t) => t.text)).toEqual(['0', String(half), `${2 * half} m`]);
    const xs = bar.strokes.flat().map((p) => p.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo((2 * half * 1000) / scale, 6);
  });

  it.each([5, 10, 20])('at 1:%i the bar placed by hand labels each tick with its own distance', (scale) => {
    const labels = scaleBarShapes(scale).flatMap((s) => (s.type === 'text' && s.text !== 'm' ? [Number(s.text)] : []));
    expect(labels).toEqual(scaleBarTicks(scale));
  });
});

const WALLS = fileURLToPath(new URL('./__fixtures__/walls-no-storey.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(WASM) && !process.env.CI ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the small model's sheets: ${missing}`);

describe.skipIf(missing !== null)('the printed sheets of a small model', () => {
  /** The two walls as a piece a tenth of their size: 0.6 x 0.4 m, 0.3 m high. */
  const small = readFileSync(WALLS, 'utf8').replace('.LENGTHUNIT.,$,', '.LENGTHUNIT.,.DECI.,');

  it('state their scale under each drawing and in the title block, in the lettering and pens of any sheet, and no title meets the next', async () => {
    const draw = async (ifc: string) => { const model = await openModel(new TextEncoder().encode(ifc)); return sheetGraphics(generateDefaultSet(model)!, model); };
    const [sheets, full] = [await draw(small), await draw(readFileSync(WALLS, 'utf8'))];
    const titles = (s: (typeof sheets)[number]) => s.texts.filter((t) => t.layer === 'VIEWPORT-LABELS' && / {2}1:\d+$/.test(t.text));
    expect(sheets.map((s) => s.number)).toEqual(full.map((s) => s.number));
    for (const [i, sheet] of sheets.entries()) {
      const under = titles(sheet);
      const [scale] = [...new Set(under.map((t) => t.text.split('  ')[1]))];
      expect(['1:5', '1:10', '1:20']).toContain(scale);
      expect(sheet.texts.some((t) => t.text === scale)).toBe(true);
      expect(under.map((t) => t.size)).toEqual(titles(full[i]).map((t) => t.size));
      const pens = (s: (typeof sheets)[number]) => new Set((s.strokes ?? []).map((k) => k.width));
      for (const w of pens(sheet)) expect([...pens(full[i])], `${sheet.number} pen ${w}`).toContain(w);
      const [a, b] = under.sort((p, q) => p.at.x - q.at.x);
      if (b) expect(a.at.x + textWidthEm(a.text) * a.size).toBeLessThan(b.at.x - 6);
    }
  }, 120_000);
});
