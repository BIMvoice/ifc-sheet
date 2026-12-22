/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The dimension figures of bloc-p4's annotated plans, through the path `ifcsheet build --annotate` takes. Its north front opens
 * in recesses 0.82 m deep, whose strings stood 25 mm (0.25 mm on paper) from the front's: 16 pairs of figures printed over each
 * other ("2.60" on "14.60", "1.44" on "8.61") and 115 pairs of dimensions lay on one line.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { ALL_CHOICES } from './annotate/choices.js';
import { annotateSetHeadless } from './annotate/headless.js';
import { generateDefaultSet } from './default-set.js';
import { dimensionLayout } from './dimension-figure.js';
import type { AnnotationShape, DraftEntity, Pt } from './draft-types.js';
import { figureUp } from './figure-layout.js';
import { openModel } from './headless.js';
import { textBlock } from './text-block.js';

const BLOC = fileURLToPath(new URL('../../../apps/viewer/public/samples/bloc-p4.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the dimension figures test: ${missing}`);

type Dim = Extract<AnnotationShape, { type: 'dimension' }>;
interface Box { x0: number; y0: number; x1: number; y1: number; what: string; d: DraftEntity }

const boxOf = (pts: Pt[], what: string, d: DraftEntity): Box => ({
  x0: Math.min(...pts.map((p) => p.x)), y0: Math.min(...pts.map((p) => p.y)), x1: Math.max(...pts.map((p) => p.x)), y1: Math.max(...pts.map((p) => p.y)), what, d,
});
const meet = (a: Box, b: Box): boolean => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > -1e-9 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > -1e-9;

/** The glyph box of a dimension's figure and the box of each of its lines (extension, extension, dimension): all run along the axes here. */
function printed(d: DraftEntity): { figure: Box; lines: Box[] } {
  const shape = d.shape as Dim, h = shape.height;
  const l = dimensionLayout(shape, { extGap: 0.4 * h, extOver: 0.6 * h }, { up: -1, right: 1 });
  const along = { x: Math.cos(l.textAngle), y: Math.sin(l.textAngle) }, up = figureUp(along, -1, 1);
  const w = textBlock(l.label, h).outer.x1 / 2;
  const c = (s: number, t: number): Pt => ({ x: l.textAt.x + along.x * s + up.x * t, y: l.textAt.y + along.y * s + up.y * t });
  return {
    figure: boxOf([c(-w, 0.3 * h), c(w, 0.3 * h), c(-w, 1.02 * h), c(w, 1.02 * h)], `${l.label} of ${String(d.params.dimAll)}`, d),
    lines: l.lines.slice(0, 3).map((s) => boxOf([s.a, s.b], `a line of ${l.label} of ${String(d.params.dimAll)}`, d)),
  };
}

// The dimensions each annotated plan has. Recounted when a set began to read its meshes in element order (`inElementOrder`): the room
// dimensions that fit were chosen in the order the meshes loaded, and the same ones are now chosen from the meshes in any order (checked
// reversed and shuffled). On every plan the room at x 2.8 to 9.7 m gains its width, and its length line stands 0.25 m further in. On the
// Etaj plans the 2.32 m width moves from the room at x 20 to 22.3 m to the one at x 0.35 to 2.67 m; on Parter the first has its length
// instead, and the room at x 0.7 m gains its length. No figure lies on another. Before: Parter 158, each Etaj 156.
const PLANS = { Parter: 160, 'Etaj 1': 157, 'Etaj 2': 157, 'Etaj 3': 157, 'Etaj 4': 157 };

describe.skipIf(missing !== null)('the dimension figures of the annotated plans of bloc-p4', () => {
  const plans = new Map<string, DraftEntity[]>();
  const plan = (name: string): DraftEntity[] => plans.get(name) ?? [];

  beforeAll(async () => {
    const model = await openModel(new Uint8Array(readFileSync(BLOC)));
    const set = generateDefaultSet(model, {})!;
    const done = await annotateSetHeadless({ model, set, choices: ALL_CHOICES });
    for (const v of set.document.views) if (v.kind === 'plan') plans.set(v.name, done.all.filter((d) => d.viewId === v.id && d.shape.type === 'dimension'));
  }, 300_000);

  it.each(Object.entries(PLANS))('%s: no figure lies on another figure or on the line of another dimension', (name, count) => {
    const all = plan(name).map(printed);
    expect(all).toHaveLength(count);
    const hits: string[] = [];
    all.forEach(({ figure }, i) => {
      for (const o of all.slice(i + 1)) if (meet(figure, o.figure)) hits.push(`${figure.what} on ${o.figure.what}`);
      for (const o of all) for (const line of o.lines) if (line.d !== figure.d && meet(figure, line)) hits.push(`${figure.what} on ${line.what}`);
    });
    expect(hits).toEqual([]);
  });

  it('the strings of the recess stand inside those of the front, 8 mm apart on paper, and measure what they measured', () => {
    const of = (kind: string, face: string) => plan('Parter').filter((d) => String(d.params.dimAll).startsWith(`${kind}:0,1@${face}|`)).map((d) => d.shape as Dim);
    const lines = ['-0.80', '0.02'].flatMap((face) => ['inner', 'middle', 'overall'].map((kind) => of(kind, face)[0].at.y.toFixed(2)));
    expect(lines).toEqual(['1.20', '2.00', '2.80', '3.60', '4.40', '5.20']);
    const [total] = of('overall', '-0.80');
    expect(Math.abs(total.a.x - total.b.x)).toBeCloseTo(14.6, 6);
  });
});
