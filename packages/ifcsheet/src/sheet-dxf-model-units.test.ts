/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #831: a sheet's DXF in model units is the viewport as it reads on the paper, at true size about the drawing's origin, y up: a plan was
 * written mirrored about X, at (x, -y). The paper-units file is the sheet's millimetres with y flipped about the paper's height, as before.
 */

import { describe, expect, it } from 'vitest';
import { dxfEntities, dxfText } from './__fixtures__/dxf-text.js';
import type { SheetGraphic } from './sheet-graphic.js';

/**
 * A 1:50 viewport (20 mm of paper per metre) whose drawing's origin is at paper (100, 100): from the origin 1 m east (20 mm right),
 * then 2 m north (40 mm up the paper, so y falls), then a quarter circle of 1 m about (100, 60) turning left, north to west.
 */
const arc = Array.from({ length: 8 }, (_, i) => {
  const a = (Math.PI / 2) * ((i + 1) / 8);
  return { x: 100 + 20 * Math.cos(a), y: 60 - 20 * Math.sin(a) };
});
const path = [{ x: 100, y: 100 }, { x: 120, y: 100 }, { x: 120, y: 60 }, ...arc];
const sheet: SheetGraphic = {
  sheetId: 's', number: 'A-101', name: 'Plan', paper: { w: 420, h: 297 },
  frame: [[{ x: 5, y: 5 }, { x: 415, y: 5 }, { x: 415, y: 292 }, { x: 5, y: 292 }, { x: 5, y: 5 }]],
  fills: [], cut: [], lines: [],
  pens: [{ layer: 'CUT', stroke: '#000000', width: 0.5, fill: null, runs: [path], regions: [], frame: { x: 100, y: 100, s: 20 } }],
  symbols: { strokes: [], solids: [] }, marks: [], texts: [], images: [], underlays: [], viewports: [],
};

const cutPoints = (dxf: string) => dxfEntities(dxf).filter((e) => e.layer === 'CUT').flatMap((e) => e.points);
/** Twice the signed area of a run closed back to its start: positive when it turns left (counter-clockwise, y up). */
const turning = (pts: { x: number; y: number }[]) => pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p.x * q.y - q.x * p.y; }, 0);

describe('a sheet DXF in model units (#831)', () => {
  it('writes the viewport at its model coordinates, north up, not mirrored about X', () => {
    const pts = cutPoints(dxfText(sheet, { units: 'model' }));
    expect(pts[0].x).toBeCloseTo(0, 9);
    expect(pts[0].y).toBeCloseTo(0, 9);
    expect(pts[1].x).toBeCloseTo(1, 9);
    expect(pts[1].y).toBeCloseTo(0, 9);
    // Up the paper is north: +2 m, where the mirrored file had -2 m.
    expect(pts[2].x).toBeCloseTo(1, 9);
    expect(pts[2].y).toBeCloseTo(2, 9);
  });

  it('keeps the sense of every turn: an arc that turns left on the paper turns left in the model', () => {
    const paper = cutPoints(dxfText(sheet));
    const model = cutPoints(dxfText(sheet, { units: 'model' }));
    expect(Math.sign(turning(model))).toBe(Math.sign(turning(paper)));
    // And at true size: the paper's area over (20 mm per metre) squared.
    expect(turning(model)).toBeCloseTo(turning(paper) / 400, 3);
  });

  it('writes the paper-units file as before: the sheet\'s millimetres, y flipped about the paper\'s height', () => {
    const pts = cutPoints(dxfText(sheet));
    expect(pts.map((p) => [p.x, p.y])).toEqual(path.map((p) => [Number(p.x.toFixed(4)), Number((297 - p.y).toFixed(4))]));
  });
});

/** The dash lengths of line type `name` in a DXF's LTYPE table (group 49), as written. */
function dashesOf(dxf: string, name: string): number[] {
  const lines = dxf.split(/\r?\n/).map((l) => l.trim());
  const at = lines.findIndex((l, i) => l === 'LTYPE' && lines[i - 1] === '0' && lines.slice(i, i + 12).includes(name));
  if (at < 0) return [];
  const out: number[] = [];
  // Code and value pairs from the record's first code to the next record (code 0).
  for (let i = at + 1; i + 1 < lines.length && lines[i] !== '0'; i += 2) if (lines[i] === '49') out.push(Number(lines[i + 1]));
  return out;
}

describe('a sheet DXF in model millimetres (#1078)', () => {
  const dashed: SheetGraphic = { ...sheet, pens: [{ ...sheet.pens[0], layer: 'HIDDEN', dash: [2, 1] }] };
  const points = (dxf: string, layer: string) => dxfEntities(dxf).filter((e) => e.layer === layer).flatMap((e) => e.points);

  it('writes every point at 1000 times its place in metres, and says millimetres ($INSUNITS 4)', () => {
    const m = cutPoints(dxfText(sheet, { units: 'model' }));
    const mm = cutPoints(dxfText(sheet, { units: 'model-mm' }));
    expect(mm[1].x).toBeCloseTo(1000, 6);
    expect(mm[2].y).toBeCloseTo(2000, 6);
    expect(mm.length).toBe(m.length);
    // The writer rounds to 4 decimals: the metre file to a tenth of a millimetre.
    mm.forEach((p, i) => {
      expect(p.x / 1000).toBeCloseTo(m[i].x, 3);
      expect(p.y / 1000).toBeCloseTo(m[i].y, 3);
    });
    expect(dxfText(sheet, { units: 'model-mm' })).toMatch(/\$INSUNITS\s+70\s+4\b/);
    expect(dxfText(sheet, { units: 'model' })).toMatch(/\$INSUNITS\s+70\s+6\b/);
  });

  it('draws a line type\'s dashes at the view\'s scale in the file\'s units: a 3 mm dash on the paper at 1:50 is 150 mm', () => {
    const dashedLines = (units: 'paper' | 'model' | 'model-mm') => dashesOf(dxfText(dashed, { units }), 'DASHED');
    const paper = dashedLines('paper');
    const m = dashedLines('model');
    const mm = dashedLines('model-mm');
    expect(paper.length).toBeGreaterThan(0);
    // 20 mm of paper per metre: a paper dash of d mm is d / 20 m of model, d / 20 * 1000 mm.
    expect(m.length).toBe(paper.length);
    expect(mm.length).toBe(paper.length);
    m.forEach((d, i) => expect(d).toBeCloseTo(paper[i] / 20, 4));
    mm.forEach((d, i) => expect(d).toBeCloseTo(paper[i] * 50, 4));
    expect(points(dxfText(dashed, { units: 'model-mm' }), 'HIDDEN').length).toBeGreaterThan(0);
  });
});

/** Each entity of a DXF's ENTITIES section on `layer`, as its group codes, code by code. */
function entityCodes(dxf: string, layer: string): Map<string, string>[] {
  const lines = dxf.split(/\r?\n/).map((l) => l.trim());
  const start = lines.indexOf('ENTITIES');
  const out: Map<string, string>[] = [];
  let current: Map<string, string> | null = null;
  for (let i = start + 1; i + 1 < lines.length; i += 2) {
    if (lines[i] === '0') {
      if (current?.get('8') === layer) out.push(current);
      if (lines[i + 1] === 'ENDSEC') break;
      current = new Map();
    } else current?.set(lines[i], lines[i + 1]);
  }
  return out;
}

describe('a sheet DXF in model units with viewports at two scales', () => {
  // A 1:50 view (20 mm of paper per metre) and a 1:100 view (10 mm per metre), each with a dashed line.
  const line = [{ x: 100, y: 100 }, { x: 140, y: 100 }];
  const twoScales: SheetGraphic = {
    ...sheet,
    pens: [
      { layer: 'HIDDEN', stroke: '#000000', width: 0.25, fill: null, dash: [2, 1], runs: [line], regions: [], frame: { x: 100, y: 100, s: 20 } },
      { layer: 'HIDDEN', stroke: '#000000', width: 0.25, fill: null, dash: [2, 1], runs: [line.map((p) => ({ x: p.x + 150, y: p.y }))], regions: [], frame: { x: 250, y: 100, s: 10 } },
    ],
  };

  it('draws each view\'s dashes at its own scale: the 1:100 view\'s entities carry line-type scale 2 (group code 48)', () => {
    for (const units of ['model', 'model-mm'] as const) {
      const [first, second] = entityCodes(dxfText(twoScales, { units }), 'HIDDEN');
      expect(first.has('48'), units).toBe(false);
      expect(Number(second.get('48')), units).toBeCloseTo(2, 9);
    }
  });

  it('writes no line-type scale on a sheet in paper units, nor where every view has the one scale', () => {
    expect(entityCodes(dxfText(twoScales), 'HIDDEN').some((e) => e.has('48'))).toBe(false);
    const oneScale: SheetGraphic = { ...twoScales, pens: twoScales.pens.map((p) => ({ ...p, frame: { ...p.frame!, s: 20 } })) };
    expect(entityCodes(dxfText(oneScale, { units: 'model' }), 'HIDDEN').some((e) => e.has('48'))).toBe(false);
  });
});
