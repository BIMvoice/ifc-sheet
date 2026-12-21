/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** Radius, diameter and angular dimensions are DIMENSION entities with a block of the drawn parts, as the linear ones are. */
import { describe, expect, it } from 'vitest';
import { DxfR2000 } from './dxf-r2000.js';
import type { CurvedPoints } from './dxf-dimension-curved.js';

type Rec = { type: string; codes: [string, string][] };

function records(dxf: string, section: string): Rec[] {
  const l = dxf.split(/\r?\n/).map((s) => s.trim());
  let i = l.findIndex((v, k) => v === section && l[k - 1] === '2');
  const out: Rec[] = [];
  for (i += 1; i + 1 < l.length && !(l[i] === '0' && l[i + 1] === 'ENDSEC'); i += 2) {
    if (l[i] === '0') out.push({ type: l[i + 1], codes: [] });
    else out[out.length - 1]?.codes.push([l[i], l[i + 1]]);
  }
  return out;
}
const value = (r: Rec, code: string) => r.codes.find(([c]) => c === code)?.[1];
const num = (r: Rec, code: string) => Number(value(r, code));

const STYLE = { textHeight: 1.8, arrowSize: 1.5, tick: false, extGap: 0, extOver: 0, above: true };

function write(points: CurvedPoints, label: string) {
  const w = new DxfR2000();
  w.dimension(points, STYLE, label, 'A-ANNO-DIMS', undefined, () => {
    w.line({ x: 0, y: 0 }, { x: 10, y: 0 }, 'A-ANNO-DIMS');
    w.text(points.text, label, 1.8, 'A-ANNO-DIMS');
  });
  const dxf = new TextDecoder('latin1').decode(w.bytes('test'));
  const dim = records(dxf, 'ENTITIES').find((r) => r.type === 'DIMENSION')!;
  const blocks = records(dxf, 'BLOCKS');
  return { dxf, dim, blocks, entities: records(dxf, 'ENTITIES') };
}

describe('radial and angular DIMENSION entities', () => {
  it('writes a radius: type 4, the centre as definition point, the point on the circle as 15, its radius measured, its figure as text', () => {
    const { dim, blocks, entities } = write({ kind: 'radius', c: { x: 10, y: 20 }, rim: { x: 13, y: 24 }, text: { x: 15, y: 26 } }, 'R 5,00');
    expect(num(dim, '70')).toBe(4 | 32 | 128);
    expect([num(dim, '10'), num(dim, '20')]).toEqual([10, 20]);
    expect([num(dim, '15'), num(dim, '25')]).toEqual([13, 24]);
    expect([num(dim, '11'), num(dim, '21')]).toEqual([15, 26]);
    expect(num(dim, '42')).toBeCloseTo(5, 6);
    expect(value(dim, '1')).toBe('R 5,00');
    expect(dim.codes.map(([c, v]) => (c === '100' ? v : null)).filter(Boolean)).toEqual(['AcDbEntity', 'AcDbDimension', 'AcDbRadialDimension']);
    // The block it names holds the drawn line and text, and nothing of them stands loose.
    const name = value(dim, '2')!;
    const at = blocks.findIndex((r) => r.type === 'BLOCK' && value(r, '2') === name);
    expect(name).toMatch(/^\*D\d+$/);
    expect(blocks.slice(at, blocks.findIndex((r, i) => i > at && r.type === 'ENDBLK')).map((r) => r.type)).toEqual(['BLOCK', 'LINE', 'TEXT']);
    expect(entities.map((r) => r.type)).toEqual(['DIMENSION']);
  });

  it('writes a diameter: type 3, both ends of the diameter, its length measured', () => {
    const { dim } = write({ kind: 'diameter', a: { x: 0, y: 0 }, b: { x: 6, y: 8 }, text: { x: 3, y: 9 } }, 'Ø 10,00');
    expect(num(dim, '70')).toBe(3 | 32 | 128);
    expect([num(dim, '10'), num(dim, '20')]).toEqual([0, 0]);
    expect([num(dim, '15'), num(dim, '25')]).toEqual([6, 8]);
    expect(num(dim, '42')).toBeCloseTo(10, 6);
    expect(dim.codes.some(([c, v]) => c === '100' && v === 'AcDbDiametricDimension')).toBe(true);
  });

  it('writes an angular dimension: type 5, the legs as 13 and 14, the vertex as 15, the arc point as 10, the angle in radians', () => {
    const { dim } = write({ kind: 'angular', c: { x: 1, y: 1 }, a: { x: 5, y: 1 }, b: { x: 1, y: 5 }, arc: { x: 3, y: 3 }, text: { x: 3.5, y: 3.5 } }, '90,0°');
    expect(num(dim, '70')).toBe(5 | 32 | 128);
    expect([num(dim, '13'), num(dim, '23')]).toEqual([5, 1]);
    expect([num(dim, '14'), num(dim, '24')]).toEqual([1, 5]);
    expect([num(dim, '15'), num(dim, '25')]).toEqual([1, 1]);
    expect([num(dim, '10'), num(dim, '20')]).toEqual([3, 3]);
    expect(num(dim, '42')).toBeCloseTo(Math.PI / 2, 6);
    expect(value(dim, '1')).toBe('90,0°');
    expect(dim.codes.some(([c, v]) => c === '100' && v === 'AcDb3PointAngularDimension')).toBe(true);
  });

  it('measures the smaller angle between the legs whichever way they are given', () => {
    const { dim } = write({ kind: 'angular', c: { x: 0, y: 0 }, a: { x: 0, y: 4 }, b: { x: 4, y: 0 }, arc: { x: 2, y: 2 }, text: { x: 2, y: 2 } }, '90°');
    expect(num(dim, '42')).toBeCloseTo(Math.PI / 2, 6);
    // Given clockwise (as a paper flipped upright gives them), the legs are swapped so a CAD program, measuring counter-clockwise from
    // 13 to 14, reads 90 degrees and not 270: 13 is the leg on the x axis, 14 the one on the y axis.
    expect([num(dim, '13'), num(dim, '23')]).toEqual([4, 0]);
    expect([num(dim, '14'), num(dim, '24')]).toEqual([0, 4]);
  });
});
