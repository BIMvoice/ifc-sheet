/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * By element, a material's hatch goes on its element's layer from the engine's sheets as from the app's. The engine's hatch pens carried
 * no element tags: `ifcsheet build --dxf-layers element` wrote every pattern HATCH on HATCH, and an external and an internal wall of
 * one material, joined round a corner, were one HATCH across two layers' walls. Now a hatch pen is one subject's (`materialPens` with
 * the `element` of `elementPens`): two walls of one material and one subject still join, two subjects never do.
 */

import { describe, expect, it } from 'vitest';
import type { Drawing2D, DrawingLine, DrawingPolygon } from '@ifc-lite/drawing-2d';
import { dxfText } from './__fixtures__/dxf-text.js';
import type { ProjectDocument, ProjectSheet } from './document.js';
import type { DxfSheetOptions } from './dxf-export-options.js';
import { materialResolver } from './material-drawing.js';
import { sheetGraphic, type SheetGraphic } from './sheet-graphic.js';
import { PEN_TABLE } from './view-style.js';

type P = { x: number; y: number };
const rect = (x0: number, y0: number, x1: number, y1: number): P[] => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];

/** A wall 4 m long and one 3 m long, both 0.3 m thick and of one brick, meeting at a corner: each runs through the corner's square. */
const ALONG = rect(0, 0, 4, 0.3);
const UP = rect(0, 0, 0.3, 3);
const BRICK = 'Masonry - Brick';

const wall = (entityId: number, outer: P[]): DrawingPolygon => ({ polygon: { outer, holes: [] }, entityId, ifcType: 'IfcWall', modelIndex: 0, isCut: true } as DrawingPolygon);
const edges = (entityId: number, ring: P[]): DrawingLine[] => ring.map((start, i) => ({ line: { start, end: ring[(i + 1) % ring.length] }, category: 'cut', visibility: 'visible', entityId, ifcType: 'IfcWall', modelIndex: 0, depth: 0 } as DrawingLine));
const drawing = { cutPolygons: [wall(1, ALONG), wall(2, UP)], lines: [...edges(1, ALONG), ...edges(2, UP)], bounds: { min: { x: -1, y: -1 }, max: { x: 5, y: 4 } }, config: { plane: { axis: 'y', position: 0, flipped: false } } } as unknown as Drawing2D;
const materials = materialResolver({ nameOf: () => BRICK, layers: () => null }, [{ id: 'b', name: BRICK, hatch: 'BRICKCUT2' }]);
const doc = { views: [{ id: 'v', kind: 'section', name: 'S', scale: 50 }], sheets: [], viewTemplates: [] } as unknown as ProjectDocument;
const sheet = { id: 's', number: 'A-1', name: 'S', paper: 'A3', orientation: 'landscape', viewports: [{ viewId: 'v', x: 100, y: 100, scale: 50 }] } as unknown as ProjectSheet;

/** The sheet, wall 1 external and wall 2 as `second` says (`Pset_WallCommon.IsExternal`). */
const made = (secondExternal: boolean, dxf: DxfSheetOptions): SheetGraphic => sheetGraphic(sheet, doc, new Map([['v', drawing]]), null, new Map(), undefined,
  (id) => ({ Pset_WallCommon: { IsExternal: id === 1 ? true : secondExternal } }), PEN_TABLE, undefined, undefined, undefined, undefined, undefined, undefined, undefined, materials, dxf);

/** The sheet's DXF as far as the brick goes: each pattern HATCH (its layer and its first loop's point count), the layers that hold a type of entity, and how many lines and polylines a layer holds. */
function brick(g: SheetGraphic, layers: 'pen' | 'element'): { hatches: { layer: string; points: string }[]; layersOf: (type: string) => string[]; strokesOn: (layer: string) => number } {
  const l = dxfText(g, { layers }).split(/\r?\n/).map((v) => v.trim());
  const start = l.findIndex((v, i) => v === 'ENTITIES' && l[i - 1] === '2');
  const records: { type: string; codes: [string, string][] }[] = [];
  for (let i = start + 1; i + 1 < l.length; i += 2) {
    if (l[i] === '0' && l[i + 1] === 'ENDSEC') break;
    if (l[i] === '0') records.push({ type: l[i + 1], codes: [] });
    else records[records.length - 1]?.codes.push([l[i], l[i + 1]]);
  }
  const one = (r: (typeof records)[number], code: string) => r.codes.find(([c]) => c === code)?.[1] ?? '';
  return {
    hatches: records.filter((r) => r.type === 'HATCH' && one(r, '2') === 'BRICKCUT2').map((r) => ({ layer: one(r, '8'), points: one(r, '93') })).sort((a, b) => a.layer.localeCompare(b.layer)),
    layersOf: (type) => [...new Set(records.filter((r) => r.type === type).map((r) => one(r, '8')))].sort(),
    strokesOn: (layer) => records.filter((r) => (r.type === 'LINE' || r.type === 'LWPOLYLINE') && one(r, '8') === layer).length,
  };
}

const hatchPens = (g: SheetGraphic) => g.pens.filter((p) => p.layer === 'HATCH');

describe('a sheet by element: a material\'s hatch is on its element\'s layer', () => {
  it('an external and an internal wall of one material are two hatch pens, each tagged as its wall\'s lines are', () => {
    const g = made(false, { byElement: true, hatchPatterns: true });
    const pens = hatchPens(g);
    expect(pens.map((p) => `${p.ifcType} ${p.external}`).sort()).toEqual(['IfcWall false', 'IfcWall true']);
    // Each pen holds its own wall's strokes and its one region.
    for (const p of pens) {
      expect(p.runs.length).toBeGreaterThan(0);
      expect(p.patterns).toHaveLength(1);
      expect(p.patterns?.[0].joined).toBeUndefined();
      expect(p.patterns?.[0].strokes).toEqual({ from: 0, count: p.runs.length });
    }
  });

  it('the DXF writes each wall\'s HATCH on its wall\'s layer, not joined across them, and nothing on HATCH', () => {
    const file = brick(made(false, { byElement: true, hatchPatterns: true }), 'element');
    expect(file.hatches).toEqual([{ layer: 'A-WALL-EXTR', points: '4' }, { layer: 'A-WALL-INTR', points: '4' }]);
    expect(file.layersOf('HATCH')).not.toContain('HATCH');
    expect(file.layersOf('HATCH')).not.toContain('A-ANNO-PATT');
    // No stroke of the pattern is left as a line: the walls' layers hold fewer lines than when the pattern is written as its strokes.
    const strokes = brick(made(false, { byElement: true }), 'element');
    for (const layer of ['A-WALL-EXTR', 'A-WALL-INTR']) expect(file.strokesOn(layer), layer).toBeLessThan(strokes.strokesOn(layer));
    expect(file.strokesOn('HATCH') + strokes.strokesOn('HATCH')).toBe(0);
  });

  it('two walls of one material and one subject still join: one HATCH with the corner\'s six points, on their layer', () => {
    const g = made(true, { byElement: true, hatchPatterns: true });
    expect(hatchPens(g)).toHaveLength(1);
    expect(brick(g, 'element').hatches).toEqual([{ layer: 'A-WALL-EXTR', points: '6' }]);
  });

  it('with hatches as strokes, the pattern\'s lines are on the walls\' layers too', () => {
    const g = made(false, { byElement: true });
    expect(hatchPens(g).map((p) => `${p.ifcType} ${p.external}`).sort()).toEqual(['IfcWall false', 'IfcWall true']);
    expect(hatchPens(g).every((p) => p.patterns === undefined)).toBe(true);
    const file = brick(g, 'element');
    expect(file.hatches).toEqual([]);
    expect(file.strokesOn('A-WALL-EXTR')).toBeGreaterThan(0);
    expect(file.strokesOn('A-WALL-INTR')).toBeGreaterThan(0);
    expect(file.strokesOn('HATCH') + file.strokesOn('A-ANNO-PATT')).toBe(0);
  });

  it('by pen nothing changes: one untagged hatch pen, the two walls one HATCH on HATCH', () => {
    const g = made(false, { hatchPatterns: true });
    const pens = hatchPens(g);
    expect(pens).toHaveLength(1);
    expect(pens[0].ifcType).toBeUndefined();
    expect(pens[0].external).toBeUndefined();
    expect(brick(g, 'pen').hatches).toEqual([{ layer: 'HATCH', points: '6' }]);
    // The same runs as a sheet drawn by element lays, wall by wall: the split moves no stroke.
    const byElement = hatchPens(made(false, { byElement: true, hatchPatterns: true })).flatMap((p) => p.runs);
    expect(byElement).toHaveLength(pens[0].runs.length);
  });
});
