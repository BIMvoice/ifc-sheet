/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** #968, #969, #986: the paired brick cut, the concrete that does not repeat, and each pattern's own default scale and angle. */

import { describe, expect, it } from 'vitest';
import { DxfR2000 } from './dxf-r2000.js';
import { HATCH_DEFAULTS, hatchAfterPatternChange, hatchDefaults } from './hatch-defaults.js';
import { hatchSegments, type HatchSegment } from './hatch-fill.js';
import { HATCH_UNIT_M, builtInPatterns, findPattern } from './hatch-library.js';
import { serializePat, type HatchPattern } from './hatch-pattern.js';

const pattern = (name: string): HatchPattern => {
  const p = findPattern(name);
  if (!p) throw new Error(name);
  return p;
};
const rect = (w: number, h: number) => [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
/** Strokes of `name` at its default scale in a rectangle of model metres. */
const strokes = (name: string, w: number, h: number): HatchSegment[] =>
  hatchSegments([rect(w, h)], pattern(name), { scale: hatchDefaults(name).scale * HATCH_UNIT_M, angleDeg: hatchDefaults(name).angle }).segments;

/** Perpendicular offsets (paper mm at 1:`denom`) of the 45 degree lines of a pattern in a big square, sorted and distinct. */
function offsetsOnPaper(name: string, denom: number): number[] {
  const hs = strokes(name, 3, 3).map((s) => ((-s.a.x + s.a.y) / Math.SQRT2) * (1000 / denom));
  return [...new Set(hs.map((h) => Math.round(h * 1000) / 1000))].sort((a, b) => a - b);
}

describe('the brick cut is paired lines (#968)', () => {
  it('draws two 45 degree families, a pair close and the pairs apart, larger than the steel section at both scales', () => {
    const cut = pattern('BRICKCUT2');
    expect(cut.families.map((f) => f.angleDeg)).toEqual([45, 45]);
    for (const denom of [50, 100]) {
      const brick = offsetsOnPaper('BRICKCUT2', denom);
      const steel = offsetsOnPaper('STEEL', denom);
      const gaps = (o: number[]) => o.slice(1).map((v, i) => v - o[i]);
      const [brickPair, brickRest] = [Math.min(...gaps(brick)), Math.max(...gaps(brick))];
      const [steelPair, steelRest] = [Math.min(...gaps(steel)), Math.max(...gaps(steel))];
      // Paired: the close gap is well under the far one.
      expect(brickPair / brickRest).toBeLessThan(0.4);
      // Clearly larger than steel, in the gap of a pair and between pairs, and steel is the finer.
      expect(brickRest).toBeGreaterThan(steelRest * 1.5);
      expect(brickPair).toBeGreaterThan(steelPair);
      // On paper at 1:100 the pairs are 2 to 3 mm apart, so a 250 mm wall (2.5 mm) shows a pair, and every pair readable at 1:50 (4 to 6 mm).
      expect(brickRest + brickPair).toBeGreaterThan(denom === 100 ? 2 : 4);
      expect(brickRest + brickPair).toBeLessThan(denom === 100 ? 3 : 6);
    }
  });

  it('keeps the old BRICKCUT, byte for byte, for a project that saved it, and no longer offers it', () => {
    expect(serializePat([pattern('BRICKCUT')])).toBe('*BRICKCUT, Masonry cut: 45 degree lines, 2.5 mm apart (a brick or block wall cut by a plan or section)\n45, 0, 0, 0, 2.5\n');
    expect(builtInPatterns().map((p) => p.name)).not.toContain('BRICKCUT');
    expect(builtInPatterns().map((p) => p.name)).toContain('BRICKCUT2');
    expect(hatchDefaults('BRICKCUT')).toEqual({ scale: 1, angle: 0 });
  });
});

describe('the concrete does not repeat (#969)', () => {
  it('keeps the old CONCRETE as saved, and offers CONCRETE2', () => {
    expect(serializePat([pattern('CONCRETE')])).toContain('135, 1.4, 0, 4.243, 4.243, 1.98, -6.505');
    expect(builtInPatterns().map((p) => p.name)).not.toContain('CONCRETE');
    expect(builtInPatterns().map((p) => p.name)).toContain('CONCRETE2');
  });

  it('is the same on two runs: two copies of the pattern and the strokes they make are equal', () => {
    expect(pattern('CONCRETE2')).toEqual(pattern('CONCRETE2'));
    expect(JSON.stringify(strokes('CONCRETE2', 2, 0.3))).toBe(JSON.stringify(strokes('CONCRETE2', 2, 0.3)));
  });

  it('has triangles of several sizes and angles, with dots', () => {
    const fams = pattern('CONCRETE2').families;
    expect(new Set(fams.map((f) => f.angleDeg)).size).toBeGreaterThan(15);
    const lengths = new Set(fams.filter((f) => f.dashes.length === 2 && f.dashes[0] > 0.5).map((f) => f.dashes[0]));
    expect(lengths.size).toBeGreaterThan(8);
    expect(fams.some((f) => f.dashes.length > 20 && f.dashes.some((d) => d > 0 && d < 0.5))).toBe(true);
  });

  it('shows no repeat shorter than 1 m at 1:50 and its default scale (the strokes do not map onto themselves under any shift under 1 m)', () => {
    const window = 3;
    const segs = strokes('CONCRETE2', window, window);
    const key = (s: HatchSegment, dx: number, dy: number) => `${Math.round((s.a.x + dx) * 1e3)},${Math.round((s.a.y + dy) * 1e3)},${Math.round((s.b.x + dx) * 1e3)},${Math.round((s.b.y + dy) * 1e3)}`;
    const all = new Set(segs.map((s) => key(s, 0, 0)));
    // The first stroke of a kind can only land on a stroke of the same length and angle: those are the candidate shifts.
    const first = segs.find((s) => Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) > 0.02 && s.a.x > 1 && s.a.y > 1)!;
    const len = Math.hypot(first.b.x - first.a.x, first.b.y - first.a.y);
    const shifts = segs.filter((s) => Math.abs(Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) - len) < 1e-3).map((s) => ({ x: s.a.x - first.a.x, y: s.a.y - first.a.y }));
    const near = shifts.filter((v) => (v.x !== 0 || v.y !== 0) && Math.hypot(v.x, v.y) < 1);
    expect(near.length).toBeGreaterThan(0);
    for (const v of near) {
      const inside = segs.filter((s) => s.a.x + v.x > 0.1 && s.a.y + v.y > 0.1 && s.b.x + v.x < window - 0.1 && s.b.y + v.y < window - 0.1 && s.a.x > 0.1 && s.a.y > 0.1);
      const hit = inside.filter((s) => all.has(key(s, v.x, v.y))).length;
      expect(hit / Math.max(1, inside.length), `shift ${v.x.toFixed(3)},${v.y.toFixed(3)}`).toBeLessThan(0.5);
    }
    // And it does repeat on its tile, so neighbouring walls continue one texture.
    const tile = 56 * HATCH_UNIT_M * hatchDefaults('CONCRETE2').scale;
    expect(tile).toBeGreaterThan(1);
  });

  it('is what the DXF carries: the HATCH definition lines read back are the pattern, and lay out the same strokes', () => {
    const p = pattern('CONCRETE2');
    const w = new DxfR2000(1);
    w.patternHatch([rect(1, 1)], p, 1, 'HATCHES', undefined, false);
    const dxf = new TextDecoder('windows-1252').decode(w.bytes('test'));
    const all = dxf.split(/\r?\n/).map((l) => l.trim());
    const from = all.indexOf('CONCRETE2');
    const start = all.indexOf('78', from);
    const pairs = all.slice(start, all.indexOf('98', start));
    const read: { angleDeg: number; origin: { x: number; y: number }; deltaX: number; deltaY: number; dashes: number[] }[] = [];
    for (let i = 2; i + 1 < pairs.length; i += 2) {
      const code = pairs[i].trim();
      const v = Number(pairs[i + 1]);
      const cur = read[read.length - 1];
      if (code === '53') read.push({ angleDeg: v, origin: { x: 0, y: 0 }, deltaX: 0, deltaY: 0, dashes: [] });
      else if (code === '43') cur.origin.x = v;
      else if (code === '44') cur.origin.y = v;
      else if (code === '45') cur.deltaX = v;
      else if (code === '46') cur.deltaY = v;
      else if (code === '49' && cur) cur.dashes.push(v);
    }
    expect(read.length).toBe(p.families.length);
    // The DXF offset is in the drawing's axes: turn it back along and across the line.
    const back = read.map((f) => {
      const t = (f.angleDeg * Math.PI) / 180;
      return { ...f, deltaX: f.deltaX * Math.cos(t) + f.deltaY * Math.sin(t), deltaY: -f.deltaX * Math.sin(t) + f.deltaY * Math.cos(t) };
    });
    const region = [rect(0.8, 0.3)];
    const direct = hatchSegments(region, p, { scale: 1, angleDeg: 0 }).segments;
    const viaDxf = hatchSegments(region, { ...p, families: back }, { scale: 1, angleDeg: 0 }).segments;
    expect(viaDxf.length).toBe(direct.length);
    const round = (s: HatchSegment) => [s.a.x, s.a.y, s.b.x, s.b.y].map((v) => Math.round(v * 1e3) / 1e3).join(',');
    expect(viaDxf.map(round).sort()).toEqual(direct.map(round).sort());
  });

  it('draws fewer strokes than the old one at the same drawn size, so a plan of walls is no heavier', () => {
    const walls = Array.from({ length: 300 }, (_, i) => [{ x: i % 20, y: Math.floor(i / 20) * 0.6 }, { x: (i % 20) + 0.9, y: Math.floor(i / 20) * 0.6 }, { x: (i % 20) + 0.9, y: Math.floor(i / 20) * 0.6 + 0.25 }, { x: i % 20, y: Math.floor(i / 20) * 0.6 + 0.25 }]);
    // Strokes, not milliseconds: what a drawing carries does not depend on how busy the machine is.
    const strokes = (name: string, scale: number): number => walls.reduce((n, loop) => n + hatchSegments([loop], pattern(name), { scale, angleDeg: 0 }).segments.length, 0);
    const scale = hatchDefaults('CONCRETE2').scale * HATCH_UNIT_M;
    const now = strokes('CONCRETE2', scale);
    expect(now).toBeGreaterThan(0);
    expect(now).toBeLessThan(strokes('CONCRETE', scale));
  });
});

describe('each pattern has its own default scale and angle (#986)', () => {
  it('has a row for every built-in pattern, and none for a name that is not one', () => {
    for (const p of builtInPatterns()) expect(HATCH_DEFAULTS[p.name], p.name).toBeDefined();
    for (const name of Object.keys(HATCH_DEFAULTS)) expect(findPattern(name), name).toBeDefined();
    expect(hatchDefaults('my-own-pattern')).toEqual({ scale: 1, angle: 0 });
  });

  it('puts several repeats of every cut pattern across a 250 mm wall at 1:100 and 1:50', () => {
    for (const p of builtInPatterns()) {
      if (p.solid || p.name === 'CONCRETE2') continue;
      const { scale } = hatchDefaults(p.name);
      // The first family's spacing across the wall, in paper mm at 1:100 and 1:50: no more than a third of the wall's width at 1:100.
      const spacing = Math.abs(p.families[0].deltaY) * scale;
      expect(spacing, `${p.name} at 1:100`).toBeLessThanOrEqual(2.5);
      expect(spacing * 2, `${p.name} at 1:50`).toBeLessThanOrEqual(5);
    }
    // Concrete: about a fifth of the old size, at an angle, and more than one triangle across the wall.
    expect(hatchDefaults('CONCRETE2')).toEqual({ scale: 0.2, angle: 20 });
  });

  it('changes pattern to the new default unless the user set a scale or angle', () => {
    expect(hatchAfterPatternChange('LINES45', { scale: 0.4, angle: 0 }, 'CONCRETE2')).toEqual({ scale: 0.2, angle: 20 });
    // The old global default every hatch started with also counts as not set.
    expect(hatchAfterPatternChange('LINES45', { scale: 1, angle: 0 }, 'CONCRETE2')).toEqual({ scale: 0.2, angle: 20 });
    // A scale the user typed stays; an angle that was not set moves.
    expect(hatchAfterPatternChange('LINES45', { scale: 0.7, angle: 0 }, 'CONCRETE2')).toEqual({ scale: 0.7, angle: 20 });
    expect(hatchAfterPatternChange('CONCRETE2', { scale: 0.2, angle: 45 }, 'LINES45')).toEqual({ scale: 0.4, angle: 45 });
  });
});
