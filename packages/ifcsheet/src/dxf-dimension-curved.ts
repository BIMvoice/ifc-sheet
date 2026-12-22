/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Radius, diameter and angular dimensions as DIMENSION entities, as `dxf-dimension.ts` does the linear ones: the points a CAD program
 * needs to measure them again, and the entity's own codes. The block holds the drawn lines and text; the figure is always written as the
 * entity's text, since a style cannot print an "R" prefix or a degree sign the way the sheet does.
 */

type P = { x: number; y: number };

const fmt = (v: number) => (Number.isFinite(v) ? Number(v.toFixed(6)).toString() : '0');

/** What a radial or angular dimension measures, its points of type `T`: the circle's centre and a point on it, a diameter's two ends, or an angle's vertex, the two legs and a point on its arc. */
export type CurvedShape<T> =
  | { kind: 'radius'; c: T; rim: T }
  | { kind: 'diameter'; a: T; b: T }
  | { kind: 'angular'; c: T; a: T; b: T; arc: T };

/** A radial or angular dimension's points in the file, with where its figure stands. */
export type CurvedPoints = CurvedShape<P> & { text: P };

/** The same shape with every point moved by `f`. */
export function mapCurved<A, B>(s: CurvedShape<A>, f: (p: A) => B): CurvedShape<B> {
  switch (s.kind) {
    case 'radius': return { kind: 'radius', c: f(s.c), rim: f(s.rim) };
    case 'diameter': return { kind: 'diameter', a: f(s.a), b: f(s.b) };
    default: return { kind: 'angular', c: f(s.c), a: f(s.a), b: f(s.b), arc: f(s.arc) };
  }
}

/** What a CAD program measures: a length in the file's units, or an angle in radians (as the DXF stores it). */
export function curvedMeasure(p: CurvedPoints): number {
  switch (p.kind) {
    case 'radius': return Math.hypot(p.rim.x - p.c.x, p.rim.y - p.c.y);
    case 'diameter': return Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y);
    default: {
      const [ax, ay, bx, by] = [p.a.x - p.c.x, p.a.y - p.c.y, p.b.x - p.c.x, p.b.y - p.c.y];
      return Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by));
    }
  }
}

const at = (code: number, p: P) => [String(code), fmt(p.x), String(code + 10), fmt(p.y), String(code + 20), '0'];

/** The DIMENSION entity's codes after its common head, for a radial or angular dimension whose figure is `label`. */
export function curvedCodes(p: CurvedPoints, block: string, style: string, label: string): string[] {
  // 32: the block is this dimension's alone; 128: its figure stands where it was drawn. Base type: 4 radius, 3 diameter, 5 angular (3 points).
  const base = p.kind === 'radius' ? 4 : p.kind === 'diameter' ? 3 : 5;
  const head = (def: P) => ['100', 'AcDbDimension', '2', block, ...at(10, def), ...at(11, p.text), '70', String(base | 32 | 128), '1', label, '42', fmt(curvedMeasure(p)), '3', style];
  switch (p.kind) {
    // Radius: the centre is the definition point and the point on the circle is 15, as ezdxf and AutoCAD write it; 40 is the leader's length.
    case 'radius': return [...head(p.c), '100', 'AcDbRadialDimension', ...at(15, p.rim), '40', '0'];
    case 'diameter': return [...head(p.a), '100', 'AcDbDiametricDimension', ...at(15, p.b), '40', '0'];
    default: {
      // A CAD program measures from the first leg to the second counter-clockwise: the legs go in the order whose sweep holds the arc,
      // or a paper flipped upright would read the 90 degrees drawn as 270.
      const [first, second] = sweepHolds(p.c, p.a, p.b, p.arc) ? [p.a, p.b] : [p.b, p.a];
      return [...head(p.arc), '100', 'AcDb3PointAngularDimension', ...at(13, first), ...at(14, second), ...at(15, p.c)];
    }
  }
}

/** Whether the counter-clockwise sweep about `c` from `a` to `b` passes through `arc`. */
function sweepHolds(c: P, a: P, b: P, arc: P): boolean {
  const turn = (p: P) => Math.atan2(p.y - c.y, p.x - c.x);
  const ccw = (from: number, to: number) => ((to - from) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
  return ccw(turn(a), turn(arc)) <= ccw(turn(a), turn(b));
}
