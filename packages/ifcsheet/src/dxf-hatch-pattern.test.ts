/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A cut face hatched with its material's pattern in the sheet's DXF (DXF audit, material patterns): one HATCH of the pattern, the
 * pattern's lines defined in the file at the size and place the sheet draws them, on paper and in model units, and none of the
 * strokes that draw it on the sheet. What has no pattern to write (an unknown name, a solid one) is as it was.
 */

import { describe, expect, it } from 'vitest';
import { dxfText } from './__fixtures__/dxf-text.js';
import { hasArea, patternAxes, patternFrame } from './dxf-hatch-pattern.js';
import { DxfR2000 } from './dxf-r2000.js';
import { findPattern } from './hatch-library.js';
import type { MaterialFaces } from './material-drawing.js';
import type { SheetGraphic, SheetPen } from './sheet-graphic.js';
import { materialPens } from './sheet-material-pens.js';
import { PEN_TABLE, viewStyler } from './view-style.js';

interface Family { angle: number; base: { x: number; y: number }; offset: { x: number; y: number }; dashes: number[] }
interface Hatch { layer: string; name: string; solid: string; associative: string; type: string; scale: number; angle: number; lines: number; boundary: { x: number; y: number }[]; families: Family[] }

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

/** Each HATCH of a DXF text, read from its group codes as a CAD program reads them. */
function hatches(dxf: string): Hatch[] {
  return records(dxf).filter((r) => r.type === 'HATCH').map((r) => {
    const one = (code: string) => r.codes.find(([c]) => c === code)?.[1] ?? '';
    const from = r.codes.findIndex(([c]) => c === '91'), count = r.codes.findIndex(([c]) => c === '78');
    const boundary: { x: number; y: number }[] = [];
    r.codes.slice(from, r.codes.findIndex(([c]) => c === '75')).forEach(([c, v], i, all) => { if (c === '10') boundary.push({ x: Number(v), y: Number(all[i + 1][1]) }); });
    const families: Family[] = [];
    for (const [c, v] of count < 0 ? [] : r.codes.slice(count + 1)) {
      const f = families[families.length - 1];
      if (c === '53') families.push({ angle: Number(v), base: { x: 0, y: 0 }, offset: { x: 0, y: 0 }, dashes: [] });
      else if (c === '43') f.base.x = Number(v);
      else if (c === '44') f.base.y = Number(v);
      else if (c === '45') f.offset.x = Number(v);
      else if (c === '46') f.offset.y = Number(v);
      else if (c === '49') f.dashes.push(Number(v));
    }
    return { layer: one('8'), name: one('2'), solid: one('70'), associative: one('71'), type: one('76'), scale: Number(one('41')), angle: Number(one('52')), lines: count < 0 ? 0 : Number(r.codes[count][1]), boundary, families };
  });
}

const pattern = (name: string) => findPattern(name)!;
const R = Math.SQRT1_2;

describe('a pattern as the pattern data of a HATCH', () => {
  it('writes BRICK as its two line families: group codes 78, then 53, 43, 44, 45, 46, 79 and 49 per line', () => {
    const w = new DxfR2000();
    w.patternHatch([[{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 20 }, { x: 0, y: 20 }]], pattern('BRICK'), 1, w.layer('HATCH', { color: '#000000' }), undefined, false);
    const [h, ...rest] = hatches(new TextDecoder('latin1').decode(w.bytes('test')));
    expect(rest).toEqual([]);
    // Not solid, not associative, pattern type 1 as ever, named after the hatch, at scale 1 and angle 0.
    expect([h.name, h.solid, h.associative, h.type, h.scale, h.angle, h.lines]).toEqual(['BRICK', '0', '0', '1', 1, 0, 2]);
    expect(h.boundary).toEqual([{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 20 }, { x: 0, y: 20 }]);
    // The courses: level lines 4 mm apart. The joints: upright dashes 4 mm long and 4 mm apart, each column 4 mm from the last and shifted
    // 4 mm along itself, the offset given in the file's axes (-4, 4), not along and across the line.
    expect(h.families).toEqual([
      { angle: 0, base: { x: 0, y: 0 }, offset: { x: 0, y: 4 }, dashes: [] },
      { angle: 90, base: { x: 0, y: 0 }, offset: { x: -4, y: 4 }, dashes: [4, -4] },
    ]);
  });

  it('reads the size, the turn and the mirror of a pattern from where its axes land', () => {
    expect(patternFrame({ o: { x: 10, y: 20 }, x: { x: 12, y: 20 }, y: { x: 10, y: 22 } })).toEqual({ origin: { x: 10, y: 20 }, unit: 2, angleDeg: 0, mirrored: false });
    // y the other way: mirrored. x the other way too: turned half round, not mirrored.
    expect(patternFrame({ o: { x: 0, y: 0 }, x: { x: 2, y: 0 }, y: { x: 0, y: -2 } })?.mirrored).toBe(true);
    const turned = patternFrame({ o: { x: 0, y: 0 }, x: { x: -2, y: 0 }, y: { x: 0, y: -2 } });
    expect(turned?.mirrored).toBe(false);
    expect(turned?.angleDeg).toBeCloseTo(180, 9);
    // No size: no frame, and the writer writes no HATCH.
    expect(patternFrame({ o: { x: 1, y: 1 }, x: { x: 1, y: 1 }, y: { x: 1, y: 2 } })).toBeNull();
    expect(patternFrame(0)).toBeNull();
  });
  // Review of the material pattern HATCH: a face outside a viewport that touches its edge clips to points along that edge.
  it('writes no boundary that encloses no area: a face that only touches its viewport\'s edge, clipped to points along it', () => {
    const w = new DxfR2000();
    const layer = w.layer('HATCH', { color: '#000000' });
    const face = [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 20 }, { x: 0, y: 20 }];
    const edge = [{ x: 40, y: 0 }, { x: 40, y: 10 }, { x: 40, y: 20 }];
    expect(w.patternHatch([edge], pattern('BRICK'), 1, layer)).toBe(false);
    expect(w.patternHatch([face, edge], pattern('BRICK'), 1, layer)).toBe(true);
    expect(hatches(new TextDecoder('latin1').decode(w.bytes('test'))).map((h) => h.boundary)).toEqual([face]);
    // Relative to the loop's own size, so the same in paper millimetres and model metres: a strip a millimetre wide in metres has area,
    // points on one turned line far from the origin have none.
    expect(hasArea([{ x: 0, y: 0 }, { x: 0.001, y: 0 }, { x: 0.001, y: 5 }, { x: 0, y: 5 }])).toBe(true);
    const c = Math.cos(Math.PI / 6), sn = Math.sin(Math.PI / 6);
    expect(hasArea([0, 1, 2].map((t) => ({ x: 1000 + 50 * t * c, y: 2000 + 50 * t * sn })))).toBe(false);
  });
});

/**
 * A 1:50 viewport (20 mm of paper per metre) whose drawing's origin is at paper (100, 100), y up the paper (a section): a 2 m by 0.5 m
 * cut face hatched with BRICKCUT2 at scale 1, a pattern unit a tenth of a metre, so 2 mm on this paper. `down`: the drawing's y runs down
 * the paper (a plan), which mirrors the pattern as the sheet's strokes show it.
 */
function sheet(down = false, patterned = true): SheetGraphic {
  const at = (p: { x: number; y: number }) => ({ x: 100 + 20 * p.x, y: 100 + (down ? 20 : -20) * p.y });
  const face = [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 0.5 }, { x: 0, y: 0.5 }].map(at);
  const pen: SheetPen = {
    layer: 'HATCH', stroke: '#000000', width: 0.13, fill: null, regions: [], frame: { x: 100, y: 100, s: 20 },
    // One of the strokes that draw the pattern on the sheet.
    runs: [[at({ x: 0, y: 0 }), at({ x: 0.5, y: 0.5 })]],
    ...(patterned ? { patterns: [{ pattern: pattern('BRICKCUT2'), loops: [face], axes: patternAxes(at, 0.1), strokes: { from: 0, count: 1 } }] } : {}),
  };
  return {
    sheetId: 's', number: 'A-301', name: 'Section', paper: { w: 420, h: 297 },
    frame: [[{ x: 5, y: 5 }, { x: 415, y: 5 }, { x: 415, y: 292 }, { x: 5, y: 292 }, { x: 5, y: 5 }]],
    fills: [], cut: [], lines: [], pens: [pen], symbols: { strokes: [], solids: [] }, marks: [], texts: [], images: [], underlays: [], viewports: [],
  };
}
const onHatchLayer = (dxf: string) => records(dxf).filter((r) => r.codes.some(([c, v]) => c === '8' && v === 'HATCH')).map((r) => r.type);

describe('a cut face hatched with its material\'s pattern in the sheet\'s DXF', () => {
  it('is one HATCH of the pattern on the paper, 2 mm per pattern unit at 1:50, from the drawing\'s origin, and no loose stroke', () => {
    const dxf = dxfText(sheet());
    expect(onHatchLayer(dxf)).toEqual(['HATCH']);
    const [h] = hatches(dxf);
    expect([h.name, h.solid, h.associative, h.type, h.lines]).toEqual(['BRICKCUT2', '0', '0', '1', 2]);
    expect(h.scale).toBeCloseTo(2, 6);
    expect(h.angle).toBeCloseTo(0, 6);
    // The face, y flipped about the paper's height.
    expect(h.boundary).toEqual([{ x: 100, y: 197 }, { x: 140, y: 197 }, { x: 140, y: 207 }, { x: 100, y: 207 }]);
    // Paired 45 degree lines: 2.4 units (4.8 mm) between pairs, the second line of a pair 0.6 units from the first.
    expect(h.families.map((f) => f.angle)).toEqual([45, 45]);
    expect(h.families[0].base.x).toBeCloseTo(100, 5);
    expect(h.families[0].base.y).toBeCloseTo(197, 5);
    expect(h.families[1].base.x).toBeCloseTo(100 - 2 * 0.424264, 5);
    expect(h.families[1].base.y).toBeCloseTo(197 + 2 * 0.424264, 5);
    for (const f of h.families) {
      expect(f.offset.x).toBeCloseTo(-4.8 * R, 5);
      expect(f.offset.y).toBeCloseTo(4.8 * R, 5);
      expect(f.dashes).toEqual([]);
    }
  });

  it('is the same pattern at true size in a model file: a tenth of a metre per unit in metres, 100 in millimetres, from the model\'s origin', () => {
    for (const [units, perMetre] of [['model', 1], ['model-mm', 1000]] as const) {
      const dxf = dxfText(sheet(), { units });
      expect(onHatchLayer(dxf)).toEqual(['HATCH']);
      const [h] = hatches(dxf);
      expect(h.scale).toBeCloseTo(0.1 * perMetre, 6);
      expect(h.boundary).toEqual([{ x: 0, y: 0 }, { x: 2 * perMetre, y: 0 }, { x: 2 * perMetre, y: 0.5 * perMetre }, { x: 0, y: 0.5 * perMetre }]);
      expect(h.families.map((f) => f.angle)).toEqual([45, 45]);
      expect(h.families[0].base).toEqual({ x: 0, y: 0 });
      // In metres the second line of a pair starts 42 mm from the first each way: written to the millimetre's thousandth, not rounded to 0.0424.
      expect(h.families[1].base.x).toBeCloseTo(-0.0424264 * perMetre, units === 'model' ? 5 : 3);
      expect(h.families[1].base.y).toBeCloseTo(0.0424264 * perMetre, units === 'model' ? 5 : 3);
      expect(h.families[0].offset.x).toBeCloseTo(-0.24 * R * perMetre, units === 'model' ? 5 : 3);
      expect(h.families[0].offset.y).toBeCloseTo(0.24 * R * perMetre, units === 'model' ? 5 : 3);
    }
  });

  it('is mirrored where the sheet draws it mirrored: a plan, whose y runs down the paper, shows the 45 degree lines falling', () => {
    const [h] = hatches(dxfText(sheet(true)));
    expect(h.families.map((f) => f.angle)).toEqual([-45, -45]);
    expect(h.families[1].base.x).toBeCloseTo(100 - 2 * 0.424264, 5);
    expect(h.families[1].base.y).toBeCloseTo(197 - 2 * 0.424264, 5);
    for (const f of h.families) {
      // Still 4.8 mm between the pairs, measured across the line, and no shift along it.
      const a = (f.angle * Math.PI) / 180;
      expect(Math.abs(-f.offset.x * Math.sin(a) + f.offset.y * Math.cos(a))).toBeCloseTo(4.8, 5);
      expect(f.offset.x * Math.cos(a) + f.offset.y * Math.sin(a)).toBeCloseTo(0, 5);
    }
  });

  it('scales the dashes with the lines: INSULATION at 1:50 on paper and in metres', () => {
    const insulated = (s: SheetGraphic): SheetGraphic => ({ ...s, pens: s.pens.map((p) => ({ ...p, patterns: p.patterns?.map((h) => ({ ...h, pattern: pattern('INSULATION') })) })) });
    const paper = hatches(dxfText(insulated(sheet())))[0], model = hatches(dxfText(insulated(sheet()), { units: 'model' }))[0];
    expect(paper.families.map((f) => f.angle)).toEqual([60, 120]);
    for (const [h, unit] of [[paper, 2], [model, 0.1]] as const) {
      for (const f of h.families) {
        expect(f.dashes.length).toBe(2);
        expect(f.dashes[0]).toBeCloseTo(4.618802 * unit, 5);
        expect(f.dashes[1]).toBeCloseTo(-4.618802 * unit, 5);
      }
    }
  });

  it('leaves a hatch pen with no pattern to write as it was: its strokes, as lines', () => {
    const dxf = dxfText(sheet(false, false));
    expect(hatches(dxf)).toEqual([]);
    expect(onHatchLayer(dxf)).toEqual(['LINE']);
  });
});

describe('the material hatches of a sheet carry their faces and patterns', () => {
  const at = (p: { x: number; y: number }) => ({ x: p.x * 10, y: 50 - p.y * 10 });
  const loop = (y0: number, y1: number) => [{ x: 0, y: y0 }, { x: 4, y: y0 }, { x: 4, y: y1 }, { x: 0, y: y1 }];
  const faces = (...hatched: [string, number, number, number][]): MaterialFaces => ({
    cutPolygons: [], lines: [], membranes: [],
    hatches: hatched.map(([name, scale, y0, y1]) => ({ loops: [loop(y0, y1)], pattern: name, scale, pen: 'hairline' as const, ifcType: 'IfcWall', entityId: 1 })),
  });
  const styler = viewStyler({ graphics: undefined, pens: PEN_TABLE });
  const box = { x: -10, y: -10, w: 100, h: 100 };

  it('each hatched face is on its pen whole, with its pattern and the pattern\'s frame at the face\'s own scale', () => {
    const pens = materialPens(faces(['BRICKCUT2', 1, 0, 0.2], ['INSULATION', 0.5, 0.2, 0.3]), styler, at, box, PEN_TABLE, [], true);
    expect(pens.length).toBe(1);
    expect(pens[0].runs.length).toBeGreaterThan(0);
    expect(pens[0].patterns?.map((h) => h.pattern.name)).toEqual(['BRICKCUT2', 'INSULATION']);
    const [brick, wool] = pens[0].patterns!;
    expect(brick.loops).toEqual([loop(0, 0.2).map(at)]);
    // A pattern unit is a tenth of a metre at scale 1: 1 mm on this paper (10 mm per metre), and half that at scale 0.5.
    expect(brick.axes).toEqual({ o: { x: 0, y: 50 }, x: { x: 1, y: 50 }, y: { x: 0, y: 49 } });
    expect(wool.axes).toEqual({ o: { x: 0, y: 50 }, x: { x: 0.5, y: 50 }, y: { x: 0, y: 49.5 } });
  });

  it('a face the viewport cuts is cut as a shape, and one outside it is not there', () => {
    const half = materialPens(faces(['BRICKCUT2', 1, 0, 0.2]), styler, at, { x: 20, y: -10, w: 100, h: 100 }, PEN_TABLE, [], true);
    expect(half[0].patterns?.[0].loops[0].map((p) => p.x).sort((a, b) => a - b)).toEqual([20, 20, 40, 40]);
    expect(materialPens(faces(['BRICKCUT2', 1, 0, 0.2]), styler, at, { x: 200, y: 200, w: 10, h: 10 }, PEN_TABLE, [], true)).toEqual([]);
  });

  it('an unknown pattern and a solid one draw no hatch pen and write no HATCH, as before', () => {
    expect(materialPens(faces(['NO-SUCH-PATTERN', 1, 0, 0.2]), styler, at, box, PEN_TABLE, [], true)).toEqual([]);
    expect(materialPens(faces(['SOLID', 1, 0, 0.2]), styler, at, box, PEN_TABLE, [], true)).toEqual([]);
    // And the writer writes nothing for a pattern with no lines.
    const w = new DxfR2000();
    w.patternHatch([loop(0, 1)], { name: 'EMPTY', description: '', families: [] }, 1, w.layer('HATCH', { color: '#000000' }));
    expect(hatches(new TextDecoder('latin1').decode(w.bytes('test')))).toEqual([]);
  });
});
