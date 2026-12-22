/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A material's pattern HATCH in a sheet's DXF is the region the sheet shows (DXF audit, material patterns; the joins of #349): two walls
 * of one material that meet round a corner are one cut face on the sheet, so they are one HATCH with the corner's outline, not a HATCH
 * per wall overlapping in the corner. The hatches are made per cut face before the join (`materialDrawing`) and their strokes stay laid
 * so: the runs a PDF draws are the same with and without the regions.
 */

import { describe, expect, it } from 'vitest';
import type { Drawing2D, DrawingLine, DrawingPolygon } from '@ifc-lite/drawing-2d';
import { dxfText } from './__fixtures__/dxf-text.js';
import { joinLikeHatches, likeCutKey, likeHatchKeys } from './cut-join-drawing.js';
import type { ProjectDocument, ProjectSheet } from './document.js';
import { materialResolver, type MaterialHatch } from './material-drawing.js';
import { sheetGraphic, type SheetGraphic } from './sheet-graphic.js';
import { PEN_TABLE } from './view-style.js';

type P = { x: number; y: number };

const rect = (x0: number, y0: number, x1: number, y1: number): P[] => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
/** A ring's distinct points, to the millimetre, sorted: its outline whatever point it starts at and whichever way it runs. */
const corners = (ring: readonly P[]): string[] => [...new Set(ring.map((p) => `${(Math.round(p.x * 1000) / 1000 + 0).toFixed(3)},${(Math.round(p.y * 1000) / 1000 + 0).toFixed(3)}`))].sort();

/** A wall 4 m long and one 3 m long, both 0.3 m thick, meeting at a corner: each runs through the corner's square, as walls are modelled. */
const ALONG = rect(0, 0, 4, 0.3);
const UP = rect(0, 0, 0.3, 3);
/** The corner as one face: an L of six points. */
const CORNER = corners([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 0.3 }, { x: 0.3, y: 0.3 }, { x: 0.3, y: 3 }, { x: 0, y: 3 }]);

describe('like hatches joined where they meet (`joinLikeHatches`)', () => {
  const a = { loops: [ALONG], name: 'a' };
  const b = { loops: [UP], name: 'b' };

  it('two hatches of one key that meet are one, with the union\'s outline, and it names both', () => {
    const joined = joinLikeHatches([a, b], () => 'brick');
    expect(joined).toHaveLength(1);
    expect(joined[0].loops).toHaveLength(1);
    expect(joined[0].loops[0]).toHaveLength(6);
    expect(corners(joined[0].loops[0])).toEqual(CORNER);
    // It speaks for the larger one and stands for both.
    expect(joined[0].name).toBe('a');
    expect(joined[0].members).toHaveLength(2);
    expect(joined[0].members).toContain(a);
    expect(joined[0].members).toContain(b);
  });

  it('hatches of two keys, of no key, or apart stay the hatches they were', () => {
    const twoKeys = joinLikeHatches([a, b], (h) => h.name);
    expect(twoKeys).toHaveLength(2);
    expect(twoKeys[0]).toBe(a);
    expect(twoKeys[1]).toBe(b);
    const noKey = joinLikeHatches([a, b], () => null);
    expect(noKey[0]).toBe(a);
    expect(noKey[1]).toBe(b);
    const far = { loops: [rect(10, 10, 14, 10.3)], name: 'far' };
    const apart = joinLikeHatches([a, far], () => 'brick');
    expect(apart).toHaveLength(2);
    expect(apart[0]).toBe(a);
    expect(apart[1]).toBe(far);
  });

  it('a hatch joins by its face\'s key, then its pattern, size and pen; a face that never joins gives none', () => {
    const face = (entityId: number, ifcType: string, outer: P[]): DrawingPolygon => ({ polygon: { outer, holes: [] }, entityId, ifcType, modelIndex: 0, isCut: true } as DrawingPolygon);
    const faces = [face(1, 'IfcWall', ALONG), face(2, 'IfcWall', UP), face(3, 'IfcBeam', rect(5, 5, 6, 6))];
    const hatch = (outer: P[], pattern: string): MaterialHatch => ({ loops: [outer], pattern, scale: 1, pen: 'hairline' });
    const keys = likeHatchKeys([hatch(ALONG, 'BRICKCUT2'), hatch(UP, 'BRICKCUT2'), hatch(UP, 'INSULATION'), hatch(faces[2].polygon.outer, 'BRICKCUT2')], faces, (p) => likeCutKey(p, 'Brick'));
    expect(keys[0]).not.toBeNull();
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
    expect(keys[3]).toBeNull();
  });
});

describe('a sheet made for a DXF: a joined corner of two walls with one material is one HATCH region', () => {
  const BRICK = 'Masonry - Brick';
  const WOOL = 'Mineral wool';
  const wall = (entityId: number, outer: P[]): DrawingPolygon => ({ polygon: { outer, holes: [] }, entityId, ifcType: 'IfcWall', modelIndex: 0, isCut: true } as DrawingPolygon);
  const edges = (entityId: number, ring: P[]): DrawingLine[] => ring.map((start, i) => ({ line: { start, end: ring[(i + 1) % ring.length] }, category: 'cut', visibility: 'visible', entityId, ifcType: 'IfcWall', modelIndex: 0, depth: 0 } as DrawingLine));
  // The drawing's bounds are wider than the walls, so the viewport's box clips neither.
  const drawing = { cutPolygons: [wall(1, ALONG), wall(2, UP)], lines: [...edges(1, ALONG), ...edges(2, UP)], bounds: { min: { x: -1, y: -1 }, max: { x: 5, y: 4 } }, config: { plane: { axis: 'y', position: 0, flipped: false } } } as unknown as Drawing2D;
  const table = [{ id: 'b', name: BRICK, hatch: 'BRICKCUT2' }, { id: 'w', name: WOOL, hatch: 'INSULATION' }];
  /** Both walls of one material, or the second of another. */
  const materials = (second: string) => materialResolver({ nameOf: (p) => (p.entityId === 1 ? BRICK : second), layers: () => null }, table);
  const doc = { views: [{ id: 'v', kind: 'section', name: 'S', scale: 50 }], sheets: [], viewTemplates: [] } as unknown as ProjectDocument;
  const sheet = { id: 's', number: 'A-1', name: 'S', paper: 'A3', orientation: 'landscape', viewports: [{ viewId: 'v', x: 100, y: 100, scale: 50 }] } as unknown as ProjectSheet;
  const made = (second: string, dxf?: { hatchPatterns?: boolean }): SheetGraphic => sheetGraphic(sheet, doc, new Map([['v', drawing]]), null, new Map(), undefined, undefined, PEN_TABLE, undefined, undefined, undefined, undefined, undefined, undefined, undefined, materials(second), dxf);
  const hatchPens = (g: SheetGraphic) => g.pens.filter((p) => p.layer === 'HATCH');
  const regionsOf = (g: SheetGraphic) => g.pens.flatMap((p) => p.patterns ?? []);
  /** The HATCH layer's entities of the sheet's DXF: each one's type and its first loop's point count (93). */
  const onHatchLayer = (g: SheetGraphic): { type: string; points: string }[] => {
    const l = dxfText(g).split(/\r?\n/).map((v) => v.trim());
    const start = l.findIndex((v, i) => v === 'ENTITIES' && l[i - 1] === '2');
    const out: { type: string; codes: [string, string][] }[] = [];
    for (let i = start + 1; i + 1 < l.length; i += 2) {
      if (l[i] === '0' && l[i + 1] === 'ENDSEC') break;
      if (l[i] === '0') out.push({ type: l[i + 1], codes: [] });
      else out[out.length - 1]?.codes.push([l[i], l[i + 1]]);
    }
    return out.filter((r) => r.codes.some(([c, v]) => c === '8' && v === 'HATCH')).map((r) => ({ type: r.type, points: r.codes.find(([c]) => c === '93')?.[1] ?? '' }));
  };

  it('the region is the cut face the sheet strokes: one, with the union\'s six points', () => {
    const g = made(BRICK, { hatchPatterns: true });
    // The sheet draws the two walls as one cut face (#349).
    expect(g.cut).toHaveLength(1);
    const regions = regionsOf(g);
    expect(regions).toHaveLength(1);
    expect(regions[0].loops).toHaveLength(1);
    expect(regions[0].loops[0]).toHaveLength(6);
    expect(corners(regions[0].loops[0])).toEqual(corners(g.cut[0]));
    expect(regions[0].pattern.name).toBe('BRICKCUT2');
  });

  it('it stands for the strokes of both walls, which stay as a PDF draws them', () => {
    const plain = made(BRICK);
    const g = made(BRICK, { hatchPatterns: true });
    expect(hatchPens(plain).flatMap((p) => p.runs).length).toBeGreaterThan(0);
    expect(hatchPens(g).map((p) => p.runs)).toEqual(hatchPens(plain).map((p) => p.runs));
    const [region] = regionsOf(g);
    const ranges = [region.strokes, ...(region.joined ?? [])];
    expect(ranges).toHaveLength(2);
    expect(ranges.every((r) => r.count > 0)).toBe(true);
    expect(ranges.reduce((n, r) => n + r.count, 0)).toBe(hatchPens(g)[0].runs.length);
    // So the DXF has the one HATCH of six points on the hatch layer and no stroke of either wall beside it.
    expect(onHatchLayer(g)).toEqual([{ type: 'HATCH', points: '6' }]);
    // Made without the wish, the sheet's DXF has the strokes, as before.
    expect(onHatchLayer(plain).some((r) => r.type === 'HATCH')).toBe(false);
  });

  it('walls of two materials do not join: each is its own region, its four points', () => {
    const g = made(WOOL, { hatchPatterns: true });
    const regions = regionsOf(g);
    expect(regions.map((r) => r.pattern.name).sort()).toEqual(['BRICKCUT2', 'INSULATION']);
    expect(regions.map((r) => r.loops[0].length)).toEqual([4, 4]);
    expect(regions.every((r) => r.joined === undefined)).toBe(true);
    expect(onHatchLayer(g).map((r) => `${r.type} ${r.points}`)).toEqual(['HATCH 4', 'HATCH 4']);
  });
});
