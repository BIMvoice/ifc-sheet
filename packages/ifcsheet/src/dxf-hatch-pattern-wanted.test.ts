/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The review of the material pattern HATCH (DXF audit, material patterns):
 * - a sheet keeps its hatched faces only when it is made for a DXF (`DxfSheetOptions.hatchPatterns`), so a PDF or SVG build clips and
 *   keeps nothing for them;
 * - a room (colour scheme) hatch, given as a plain size, is written number for number as before the material hatches;
 * - a hatch pen's runs that no HATCH stands for are still written as lines;
 * - a face with no ring of three points or more is no region.
 */

import { describe, expect, it } from 'vitest';
import type { Drawing2D, DrawingLine, DrawingPolygon } from '@ifc-lite/drawing-2d';
import { dxfText } from './__fixtures__/dxf-text.js';
import type { ProjectDocument, ProjectSheet } from './document.js';
import { patternAxes } from './dxf-hatch-pattern.js';
import { DxfR2000 } from './dxf-r2000.js';
import { hatchSegments, type HatchPattern } from './hatch.js';
import { findPattern, HATCH_UNIT_M } from './hatch-library.js';
import { materialDrawing, materialFaces, materialResolver, type LayerRef, type MaterialFaces } from './material-drawing.js';
import { sheetGraphic, type SheetGraphic, type SheetPen } from './sheet-graphic.js';
import { materialPens } from './sheet-material-pens.js';
import { PEN_TABLE, viewStyler } from './view-style.js';

type P = { x: number; y: number };

/** The entities of a DXF text as their group codes, in order. */
function records(dxf: string): { type: string; codes: [string, string][] }[] {
  const l = dxf.split(/\r?\n/).map((v) => v.trim());
  const start = l.findIndex((v, i) => v === 'ENTITIES' && l[i - 1] === '2');
  const out: { type: string; codes: [string, string][] }[] = [];
  for (let i = start + 1; i + 1 < l.length; i += 2) {
    if (l[i] === '0' && l[i + 1] === 'ENDSEC') break;
    if (l[i] === '0') out.push({ type: l[i + 1], codes: [] });
    else out[out.length - 1]?.codes.push([l[i], l[i + 1]]);
  }
  return out;
}
const onHatchLayer = (dxf: string) => records(dxf).filter((r) => r.codes.some(([c, v]) => c === '8' && v === 'HATCH'));
/** The pattern part of the first HATCH: its group codes from the style (75) on. */
const patternPart = (dxf: string): string[] => {
  const hatch = records(dxf).find((r) => r.type === 'HATCH')!;
  return hatch.codes.slice(hatch.codes.findIndex(([c]) => c === '75')).map(([c, v]) => `${c}=${v}`);
};

const styler = viewStyler({ graphics: undefined, pens: PEN_TABLE });
const loop = (y0: number, y1: number): P[] => [{ x: 0, y: y0 }, { x: 4, y: y0 }, { x: 4, y: y1 }, { x: 0, y: y1 }];
const hatched = (...list: [string, P[][]][]): MaterialFaces => ({
  cutPolygons: [], lines: [], membranes: [],
  hatches: list.map(([pattern, loops]) => ({ loops, pattern, scale: 1, pen: 'hairline' as const, ifcType: 'IfcWall', entityId: 1 })),
});
const box = { x: -10, y: -10, w: 100, h: 100 };

describe('a sheet keeps its hatched faces only for a DXF', () => {
  /** The drawing's way onto the paper, counting the points it is asked for. */
  const counting = () => {
    const calls = { n: 0 };
    return { calls, at: (p: P): P => { calls.n += 1; return { x: p.x * 10, y: 50 - p.y * 10 }; } };
  };
  const faces = hatched(['BRICKCUT2', [loop(0, 0.2)]], ['INSULATION', [loop(0.2, 0.3)]]);
  /** The strokes the two faces are drawn with: two points each, and nothing else to put on the paper. */
  const strokes = faces.hatches.reduce((n, h) => n + hatchSegments(h.loops, findPattern(h.pattern)!, { scale: h.scale * HATCH_UNIT_M, angleDeg: 0, maxSegments: 20000 }).segments.length, 0);

  it('without the wish (a PDF, an SVG, a check) only the strokes are put on the paper: no face is mapped, clipped or kept', () => {
    const { calls, at } = counting();
    const pens = materialPens(faces, styler, at, box, PEN_TABLE, []);
    expect(strokes).toBeGreaterThan(0);
    expect(calls.n).toBe(2 * strokes);
    expect(pens.flatMap((p) => p.patterns ?? [])).toEqual([]);
    expect(pens[0].runs.length).toBeGreaterThan(0);
  });

  it('with it each face is mapped once more (its four corners and the three points of its pattern\'s frame) and kept, the strokes the same', () => {
    const plain = counting(), wanted = counting();
    const without = materialPens(faces, styler, plain.at, box, PEN_TABLE, []);
    const withFaces = materialPens(faces, styler, wanted.at, box, PEN_TABLE, [], true);
    expect(wanted.calls.n - plain.calls.n).toBe(2 * (4 + 3));
    expect(withFaces[0].runs).toEqual(without[0].runs);
    // Each face says which of the pen's runs draw it: one after the other, all of them.
    const [brick, wool] = withFaces[0].patterns!;
    expect(brick.strokes.from).toBe(0);
    expect(wool.strokes.from).toBe(brick.strokes.count);
    expect(brick.strokes.count + wool.strokes.count).toBe(withFaces[0].runs.length);
    expect(brick.strokes.count).toBeGreaterThan(0);
  });

  it('a sheet made with no DXF option carries no face, one made for a DXF carries them', () => {
    const NAMES: Record<number, string> = { 10: 'Masonry - Brick', 12: 'Mineral wool' };
    const band = (materialId: number, y0: number, y1: number): DrawingPolygon => ({ polygon: { outer: loop(y0, y1), holes: [] }, entityId: 1, ifcType: 'IfcWall', modelIndex: 0, isCut: true, materialId });
    const line = (y: number): DrawingLine => ({ line: { start: { x: 0, y }, end: { x: 4, y } }, category: 'cut', visibility: 'visible', entityId: 1, ifcType: 'IfcWall', modelIndex: 0, depth: 0 } as DrawingLine);
    const layers: LayerRef[] = [{ materialId: 10, name: NAMES[10], thickness: 0.2 }, { materialId: 12, name: NAMES[12], thickness: 0.1 }];
    const drawing = { cutPolygons: [band(10, 0, 0.2), band(12, 0.2, 0.3)], lines: [line(0), line(0.2), line(0.3)], bounds: { min: { x: 0, y: 0 }, max: { x: 4, y: 0.3 } }, config: { plane: { axis: 'y', position: 0, flipped: false } } } as unknown as Drawing2D;
    const materials = materialResolver({ nameOf: (p) => (p.materialId === undefined ? null : NAMES[p.materialId] ?? null), layers: () => layers }, [{ id: 'b', name: NAMES[10], hatch: 'BRICKCUT2' }, { id: 'w', name: NAMES[12], hatch: 'INSULATION' }]);
    // The fixture hatches: the faces the sheet draws are the ones `materialFaces` gives.
    expect(materialFaces(drawing, materialDrawing(drawing, materials)).hatches.length).toBeGreaterThan(0);
    const doc = { views: [{ id: 'v', kind: 'section', name: 'S', scale: 50 }], sheets: [], viewTemplates: [] } as unknown as ProjectDocument;
    const sheet = { id: 's', number: 'A-1', name: 'S', paper: 'A3', orientation: 'landscape', viewports: [{ viewId: 'v', x: 100, y: 100, scale: 50 }] } as unknown as ProjectSheet;
    const made = (dxf?: { hatchPatterns?: boolean; byElement?: boolean }) => sheetGraphic(sheet, doc, new Map([['v', drawing]]), null, new Map(), undefined, undefined, PEN_TABLE, undefined, undefined, undefined, undefined, undefined, undefined, undefined, materials, dxf);
    const kept = (g: SheetGraphic) => g.pens.reduce((n, p) => n + (p.patterns?.length ?? 0), 0);
    const strokesOf = (g: SheetGraphic) => g.pens.filter((p) => p.layer === 'HATCH').map((p) => p.runs);
    expect(strokesOf(made()).flat().length).toBeGreaterThan(0);
    expect(kept(made())).toBe(0);
    // The other DXF options alone do not ask for them.
    expect(kept(made({ byElement: true }))).toBe(0);
    expect(kept(made({ hatchPatterns: true }))).toBeGreaterThan(0);
    // What a PDF draws is the same either way.
    expect(strokesOf(made({ hatchPatterns: true }))).toEqual(strokesOf(made()));
    // A DXF of a sheet made without them writes the strokes, as before: no pattern HATCH, lines on the hatch layer.
    const plain = onHatchLayer(dxfText(made())).map((r) => r.type);
    expect(plain.length).toBeGreaterThan(0);
    expect(plain).not.toContain('HATCH');
    expect([...new Set(onHatchLayer(dxfText(made({ hatchPatterns: true }))).map((r) => r.type))]).toEqual(['HATCH']);
  });
});

describe('a room hatch, given as a plain size, is written as it was before the material hatches', () => {
  /** A pattern whose numbers have six decimals: an origin off the grid, a step that is no round number, a dash and a gap. */
  const fine: HatchPattern = { name: 'FINE', description: '', families: [{ angleDeg: 0, origin: { x: 0.123456, y: 0.654321 }, deltaX: 0.111111, deltaY: 1.234567, dashes: [0.333333, -0.1] }] };
  const square = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }];
  const written = (at: Parameters<DxfR2000['patternHatch']>[2], mirrored: boolean) => {
    const w = new DxfR2000();
    w.patternHatch([square], fine, at, w.layer('HATCH', { color: '#000000' }), undefined, mirrored);
    return patternPart(new TextDecoder('latin1').decode(w.bytes('test')));
  };

  it('pattern type 1, angle 0 and scale 1 whatever its size, and its lines to four decimals', () => {
    // 0.35 file units per pattern unit, not mirrored: the header does not move with the size, the lines do.
    expect(written(0.35, false)).toEqual([
      '75=0', '76=1', '52=0', '41=1', '77=0', '78=1',
      '53=0', '43=0.0432', '44=0.229', '45=0.0389', '46=0.4321', '79=2', '49=0.1167', '49=-0.035',
      '98=0',
    ]);
    // Mirrored (the sheet's y flipped into the file, as the app writes a room's): the across values change sign, the rest stands.
    expect(written(0.35, true)).toEqual([
      '75=0', '76=1', '52=0', '41=1', '77=0', '78=1',
      '53=0', '43=0.0432', '44=-0.229', '45=0.0389', '46=-0.4321', '79=2', '49=0.1167', '49=-0.035',
      '98=0',
    ]);
  });

  it('while a hatch laid by its axes (a cut face\'s) states its true scale and angle, to six decimals, with the same pattern type', () => {
    // The same frame as the plain 0.35 above, given by its axes.
    expect(written({ o: { x: 0, y: 0 }, x: { x: 0.35, y: 0 }, y: { x: 0, y: 0.35 } }, false)).toEqual([
      '75=0', '76=1', '52=0', '41=0.35', '77=0', '78=1',
      '53=0', '43=0.04321', '44=0.229012', '45=0.038889', '46=0.432098', '79=2', '49=0.116667', '49=-0.035',
      '98=0',
    ]);
  });
});

/** A 1:50 viewport whose drawing's origin is at paper (100, 100), y up the paper: one hatch pen. */
function sheetOf(pen: Partial<SheetPen>): SheetGraphic {
  return {
    sheetId: 's', number: 'A-301', name: 'Section', paper: { w: 420, h: 297 }, frame: [], fills: [], cut: [], lines: [],
    pens: [{ layer: 'HATCH', stroke: '#000000', width: 0.13, fill: null, regions: [], runs: [], frame: { x: 100, y: 100, s: 20 }, ...pen }],
    symbols: { strokes: [], solids: [] }, marks: [], texts: [], images: [], underlays: [], viewports: [],
  };
}
const paper = (p: P): P => ({ x: 100 + 20 * p.x, y: 100 - 20 * p.y });
const face = [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 0.5 }, { x: 0, y: 0.5 }].map(paper);
const brick = findPattern('BRICKCUT2')!;
/** A LINE's ends as written, the left one first: x, y, x, y. */
const ends = (r: { codes: [string, string][] }) => {
  const [x1, y1, x2, y2] = ['10', '20', '11', '21'].map((c) => Number(r.codes.find(([code]) => code === c)?.[1]));
  return x1 <= x2 ? [x1, y1, x2, y2] : [x2, y2, x1, y1];
};

describe('a hatch pen that holds a pattern and line work of its own', () => {
  // Run 0 is a stroke of the face's pattern; run 1 is a line no region stands for.
  const stroke = [paper({ x: 0, y: 0 }), paper({ x: 0.5, y: 0.5 })];
  const own = [paper({ x: 3, y: 0 }), paper({ x: 4, y: 0 })];
  const both = sheetOf({ runs: [stroke, own], patterns: [{ pattern: brick, loops: [face], axes: patternAxes(paper, 0.1), strokes: { from: 0, count: 1 } }] });

  it('writes the HATCH for the face and the other run as a line, on paper', () => {
    const on = onHatchLayer(dxfText(both));
    expect(on.map((r) => r.type).sort()).toEqual(['HATCH', 'LINE']);
    // The line that is left is the pen's own (y flipped about the paper's height), not the pattern's stroke.
    expect(ends(on.find((r) => r.type === 'LINE')!)).toEqual([160, 197, 180, 197]);
  });

  it('and in model units, at its place in the model', () => {
    const on = onHatchLayer(dxfText(both, { units: 'model' }));
    expect(on.map((r) => r.type).sort()).toEqual(['HATCH', 'LINE']);
    expect(ends(on.find((r) => r.type === 'LINE')!)).toEqual([3, 0, 4, 0]);
  });

  it('keeps the strokes of a region that has nothing to write: a boundary of two points', () => {
    const none = sheetOf({ runs: [stroke, own], patterns: [{ pattern: brick, loops: [face.slice(0, 2)], axes: patternAxes(paper, 0.1), strokes: { from: 0, count: 1 } }] });
    expect(onHatchLayer(dxfText(none)).map((r) => r.type)).toEqual(['LINE', 'LINE']);
  });
});

describe('a face with no ring of three points or more', () => {
  const at = (p: P): P => ({ x: p.x * 10, y: 50 - p.y * 10 });

  it('is no region of its pen: the face beside it is the only one kept', () => {
    const pens = materialPens(hatched(['BRICKCUT2', [[{ x: 0, y: 1 }, { x: 4, y: 1 }]]], ['BRICKCUT2', [loop(0, 0.2)]]), styler, at, box, PEN_TABLE, [], true);
    expect(pens.length).toBe(1);
    expect(pens[0].patterns?.map((h) => h.loops)).toEqual([[loop(0, 0.2).map(at)]]);
    expect(pens[0].patterns?.every((h) => h.loops.every((l) => l.length >= 3))).toBe(true);
  });

  it('and neither is one the viewport leaves less than three points of', () => {
    // The viewport's edge runs along the face's side: nothing of the face is inside it.
    const pens = materialPens(hatched(['BRICKCUT2', [loop(0, 0.2)]]), styler, at, { x: 200, y: 200, w: 10, h: 10 }, PEN_TABLE, [], true);
    expect(pens.flatMap((p) => p.patterns ?? [])).toEqual([]);
  });
});
