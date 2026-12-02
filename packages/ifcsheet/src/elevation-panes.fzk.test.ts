/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #980 and #965 on the FZK house's south elevation: the panes of its windows can carry a hatch or a colour (blank by default), and the
 * opening lines of its doors and windows can be switched off. The panes of the FZK windows come from the model's own translucent glass
 * (none of them has a joinery type); typed windows take them from their symbol's lights.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { defaultWindowSpec, type JoinerySpec, type PanelOperation } from '@ifc-lite/create';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { dxfLayers, dxfText } from './__fixtures__/dxf-text.js';
import { generateDefaultSet, type DefaultSet } from './default-set.js';
import type { DraftShape } from './draft-types.js';
import { generateViewDrawings, openModel, sheetGraphics, type OpenedModel } from './headless.js';
import { builtInPatterns } from './hatch-library.js';
import { DEFAULT_JOINERY_MAPPING } from './joinery-mapping.js';
import type { OpeningSymbol } from './opening-symbols.js';
import { paneGeometry, panePaintOf } from './pane-paint.js';
import { viewOpeningSymbols } from './plan-openings.js';
import type { ViewGraphics } from './view-graphics-types.js';
import type { ElevationProjectView } from './document.js';

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(WASM) && !process.env.CI ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the elevation pane test: ${missing}`);

type P = { x: number; y: number };
const WINDOWS: ViewGraphics = { categories: { windows: { paneHatch: 'LINES45' } } };
const COLOURED: ViewGraphics = { categories: { windows: { paneFill: '#a8d0e6', paneHatch: 'LINES45' } } };

const rings = (shapes: readonly DraftShape[]): P[][] => shapes.flatMap((s) => (s.type === 'polyline' ? [s.pts] : []));
const inside = (ring: readonly P[], x: number, y: number): boolean => {
  let on = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) on = !on;
  }
  return on;
};
const slanted = (a: P, b: P): boolean => Math.abs(a.x - b.x) > 0.02 && Math.abs(a.y - b.y) > 0.02;
const segmentsOf = (shapes: readonly DraftShape[]): [P, P][] => shapes.flatMap((s): [P, P][] => {
  if (s.type !== 'polyline') return [];
  const pts = s.closed ? [...s.pts, s.pts[0]] : s.pts;
  return pts.slice(1).map((p, i) => [pts[i], p]);
});
const slantedIn = (s: OpeningSymbol): number => segmentsOf([...s.shapes, ...(s.dashed ?? [])]).filter(([a, b]) => slanted(a, b)).length;
const closedOutlines = (list: readonly OpeningSymbol[]): string[] => list.flatMap((s) => rings(s.shapes).filter((_, i) => (s.shapes[i] as { closed?: boolean }).closed)).map((r) => r.map((p) => `${p.x.toFixed(4)},${p.y.toFixed(4)}`).join(' ')).sort();

describe.skipIf(missing !== null)('panes and opening lines in the FZK south elevation (#980, #965)', () => {
  let model: OpenedModel;
  let set: DefaultSet;
  let south: ElevationProjectView;
  let drawing: Drawing2D;
  beforeAll(async () => {
    model = await openModel(new Uint8Array(readFileSync(FZK)));
    set = generateDefaultSet(model, { now: 0 })!;
    south = set.document.views.find((v): v is ElevationProjectView => v.kind === 'elevation' && v.direction === 'south')!;
    drawing = (await generateViewDrawings([south], model.buildingMeshes, set.levels, model.extent!)).get(south.id)!;
  }, 120_000);

  const symbols = (graphics?: ViewGraphics, typed?: JoinerySpec): OpeningSymbol[] => {
    const elements = typed ? Object.fromEntries(model.buildingMeshes.filter((m) => /^IFCWINDOW/i.test(m.ifcType ?? '')).map((m) => [model.dataStore.entities.getGlobalId(m.expressId), typed.id!])) : {};
    const project = { joineryTypes: typed ? [typed] : [], joineryMapping: { ...DEFAULT_JOINERY_MAPPING, elements } };
    return viewOpeningSymbols(model.buildingMeshes, drawing.config.plane, drawing, { live: { dataStore: model.dataStore, view: null }, project }, graphics);
  };
  const oneLight = (operation: PanelOperation): JoinerySpec => ({ ...defaultWindowSpec('One light'), id: 'one', width: 1, height: 1.2, columns: [1], rows: [1], panels: [{ col: 0, row: 0, operation }] });

  it('leaves the panes blank when the view says nothing (the default)', () => {
    expect(symbols().some((s) => s.panes)).toBe(false);
    expect(paneGeometry(symbols(), panePaintOf(undefined), builtInPatterns())).toBeNull();
  });

  it('gives each window the pane its model glass makes, and the hatch strokes lie inside the panes only', () => {
    const made = symbols(WINDOWS);
    const windows = made.filter((s) => s.kind === 'window');
    expect(windows.length).toBeGreaterThan(0);
    // Every window of the FZK house has translucent glass: every one has a pane.
    for (const w of windows) expect(w.panes?.length ?? 0, `window ${w.id}`).toBeGreaterThan(0);
    const g = paneGeometry(made, panePaintOf(WINDOWS), builtInPatterns())!;
    expect(g.segments.length).toBeGreaterThan(20);
    for (const s of g.segments) {
      const mx = (s.a.x + s.b.x) / 2, my = (s.a.y + s.b.y) / 2;
      expect(g.loops.some((l) => inside(l, mx, my)), `a stroke at ${mx.toFixed(2)}, ${my.toFixed(2)} lies in no pane`).toBe(true);
    }
    // A pane is the size of a window's glass, not the size of the building.
    for (const l of g.loops) {
      const xs = l.map((p) => p.x), ys = l.map((p) => p.y);
      expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(4);
      expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(3);
    }
  });

  it('puts the colour and the hatch on the sheet under the lines, tagged as windows, and in the DXF as a fill and strokes on their own layer', async () => {
    const withPaint = { ...set, document: { ...set.document, views: set.document.views.map((v) => (v.id === south.id ? { ...v, graphics: COLOURED } : v)) } };
    const plain = (await sheetGraphics(set, model)).find((s) => s.viewports.some((v) => v.viewId === south.id))!;
    const painted = (await sheetGraphics(withPaint, model)).find((s) => s.viewports.some((v) => v.viewId === south.id))!;
    expect(plain.fills.some((f) => f.ifcType === 'IfcWindow')).toBe(false);
    expect(plain.pens.some((p) => p.ifcType === 'IfcWindow' && p.layer === 'HATCH')).toBe(false);
    const fill = painted.fills.find((f) => f.ifcType === 'IfcWindow');
    expect(fill?.colour).toBe('#a8d0e6');
    const hatch = painted.pens.find((p) => p.ifcType === 'IfcWindow' && p.layer === 'HATCH');
    expect(hatch?.runs.length ?? 0).toBeGreaterThan(20);
    // The strokes stay inside the viewport box.
    const box = painted.viewports.find((v) => v.viewId === south.id)!.box;
    for (const run of hatch!.runs) for (const p of run) {
      expect(p.x).toBeGreaterThanOrEqual(box.x - 1e-6); expect(p.x).toBeLessThanOrEqual(box.x + box.w + 1e-6);
      expect(p.y).toBeGreaterThanOrEqual(box.y - 1e-6); expect(p.y).toBeLessThanOrEqual(box.y + box.h + 1e-6);
    }
    // The DXF carries the fill as a HATCH entity and the strokes on the hatch layer; the plain sheet has no fill at all.
    const dxf = dxfText(painted);
    expect(dxf).toContain('\nHATCH\n');
    expect(dxfLayers(dxf)).toContain('HATCH');
    expect(dxfText(plain)).not.toContain('\nHATCH\n');
  }, 120_000);

  it('switches the opening lines off and takes away nothing else', () => {
    const typed = oneLight('side-left');
    const on = symbols(undefined, typed), off = symbols({ elevationOpeningLines: false }, typed);
    const windowsOf = (list: OpeningSymbol[]) => list.filter((s) => s.kind === 'window').length;
    expect(windowsOf(on)).toBeGreaterThan(0);
    expect(windowsOf(off)).toBe(windowsOf(on));
    expect(on.filter((s) => s.kind === 'window').reduce((n, s) => n + slantedIn(s), 0)).toBeGreaterThan(0);
    for (const s of off) expect(slantedIn(s), `symbol ${s.id}`).toBe(0);
    // Every outline (frame, panel, sash) stays where it was; only the marks of how a leaf opens go.
    expect(closedOutlines(off.filter((s) => s.kind === 'window'))).toEqual(closedOutlines(on.filter((s) => s.kind === 'window')));
    // A door that states its operation has opening lines only, so it has none.
    const doors = (list: OpeningSymbol[]) => list.filter((s) => s.kind === 'door').length;
    expect(doors(on)).toBeGreaterThan(0);
    expect(doors(off)).toBe(0);
  });

  it('is the same drawing as before when both are left at their defaults', () => {
    const base = symbols(), explicit = symbols({ elevationOpeningLines: true });
    expect(JSON.stringify(explicit)).toBe(JSON.stringify(base));
  });
});
