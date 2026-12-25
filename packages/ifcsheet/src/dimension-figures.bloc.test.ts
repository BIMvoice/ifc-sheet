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
import { tableWidthEm } from './text-advance.js';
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
// Etaj 4 had 157 until room names moved off the roof's dashed outline (`moveOffLines`): the names of four bathrooms and a bedroom left
// space for five room dimensions that did not fit before, and two others no longer fit.
// Parter had 160 until a room's figure kept off the drawing's lines here as in the app: the 1.95 m depth of the bathroom at x 0.35 to 2.67 m,
// whose figure would touch the wall finish, is not drawn.
// Parter 159, Etaj 1 to 3 157 and Etaj 4 160 until the strings stopped measuring the plaster on the walls (`coats.ts`) and the length from
// one balcony recess to another: 26 figures fewer on Parter, 23 on each Etaj, all outside the building.
// Parter 133 and Etaj 1 to 3 134 until the tag of the east bedroom's window went outside its wall (`window-sides.ts`): its 4.43 m depth has space now.
// Then 134, 135, 135, 135 and 137: the kitchens and a bedroom had no depth and the same bathroom had other dimensions on every floor, until a room's name could step aside (`room-labels.ts`).
const PLANS = { Parter: 146, 'Etaj 1': 146, 'Etaj 2': 146, 'Etaj 3': 146, 'Etaj 4': 146 };

describe.skipIf(missing !== null)('the dimension figures of the annotated plans of bloc-p4', () => {
  const plans = new Map<string, DraftEntity[]>();
  const names = new Map<string, DraftEntity[]>();
  const plan = (name: string): DraftEntity[] => plans.get(name) ?? [];

  beforeAll(async () => {
    const model = await openModel(new Uint8Array(readFileSync(BLOC)));
    const set = generateDefaultSet(model, {})!;
    const done = await annotateSetHeadless({ model, set, choices: ALL_CHOICES });
    for (const v of set.document.views) if (v.kind === 'plan') {
      plans.set(v.name, done.all.filter((d) => d.viewId === v.id && d.shape.type === 'dimension'));
      names.set(v.name, done.all.filter((d) => d.viewId === v.id && d.params.atype === 'tagall-room'));
    }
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

  it('the string of the recesses stands inside those of the front, at least 8 mm apart on paper, and measures each recess alone', () => {
    const of = (kind: string, face: string) => plan('Parter').filter((d) => String(d.params.dimAll).startsWith(`${kind}:0,1@${face}|`)).map((d) => d.shape as Dim);
    const lines = [of('inner', '-0.80'), ...['inner', 'middle', 'overall'].map((kind) => of(kind, '0.02'))].map((s) => s[0].at.y.toFixed(2));
    // 1.20 until the strings stood beyond the balconies (`past-lines.ts`), which the first one ran across.
    expect(lines).toEqual(['1.90', '2.70', '3.50', '4.30']);
    // 14.60 from the first recess to the last ran past two kitchens and measured nothing: the front has the axes and the whole length.
    expect([...of('middle', '-0.80'), ...of('overall', '-0.80')]).toEqual([]);
    expect(of('overall', '0.02').map((d) => Math.abs(d.a.x - d.b.x).toFixed(2))).toEqual(['22.70']);
  });

  it('the same rooms carry the same dimensions on every floor, a kitchen its width and its depth', () => {
    // By the two faces a room dimension runs between, which do not depend on the floor's own GlobalIds.
    const rooms = (name: string) => plan(name).flatMap((d) => { const m = /^room:.*:([xy]\|.*)$/.exec(String(d.params.dimAll)); return m ? [m[1]] : []; }).sort();
    // The lift's and the stairwell's rooms are the same on the ground floor too.
    for (const name of Object.keys(PLANS)) expect(rooms(name), name).toEqual(rooms('Parter'));
    expect(rooms('Parter').filter((r) => { const [dir, from, to] = r.split('|'); return dir === 'y' && Number(to) - Number(from) === 460; })).toHaveLength(4);
  });

  it('no line of a room dimension runs through the name of a room as the PDF prints it', () => {
    const hits: string[] = [];
    for (const [name, dims] of plans) for (const d of names.get(name) ?? []) {
      const s = d.shape as Extract<AnnotationShape, { type: 'text' }>;
      // The PDF's face runs up to 6 % wider than the table the engine measures by.
      const rows = s.text.split('\n'), w = Math.max(...rows.map((r) => tableWidthEm(r))) * s.height * 1.06;
      const text = { x0: s.p.x, x1: s.p.x + w, y0: s.p.y - s.height, y1: s.p.y };
      for (const dim of dims.filter((x) => String(x.params.dimAll).startsWith('room:'))) {
        const line = printed(dim).lines[2];
        if (line.x1 > text.x0 && line.x0 < text.x1 && line.y1 > text.y0 && line.y0 < text.y1) hits.push(`${name}: ${line.what} through ${rows[0]}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it('the lift, which both section lines cross, and the width of the entrance have paper behind them', () => {
    const lift = (names.get('Parter') ?? []).find((d) => d.shape.type === 'text' && d.shape.text.startsWith('Lift'));
    expect(lift?.shape).toMatchObject({ mask: true });
    const masked = plan('Parter').filter((d) => (d.shape as Dim).mask).map((d) => printed(d).figure.what.split(' ')[0]);
    expect(masked).toContain('1.00');
    // Only what a line runs through: the figures beside the lines print as before.
    expect(masked.length).toBeLessThan(10);
  });

  it.each(Object.keys(PLANS))('%s: no figure of a string stands in one column with another, and no leader crosses another', (name) => {
    const strings = plan(name).filter((d) => !String(d.params.dimAll).startsWith('room:'));
    const figures = strings.map((d) => printed(d).figure), hits: string[] = [];
    // Side by side across the lines, closer than 0.8 of the text height: "0.23" beside "0.75" read as one column.
    figures.forEach((f, i) => figures.slice(i + 1).forEach((g) => {
      const near = 0.8 * (f.d.shape as Dim).height - 1e-6, upright = f.y1 - f.y0 > f.x1 - f.x0;
      if (upright !== g.y1 - g.y0 > g.x1 - g.x0) return;
      const [x, y] = upright ? [near, 0] : [0, near];
      if (meet({ ...f, x0: f.x0 - x, x1: f.x1 + x, y0: f.y0 - y, y1: f.y1 + y }, g)) hits.push(`${f.what} beside ${g.what}`);
    }));
    const leaders = strings.flatMap((d) => dimensionLayout(d.shape as Dim, {}, { up: -1, right: 1 }).lines.slice(3));
    const side = (o: Pt, a: Pt, b: Pt) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
    leaders.forEach((l, i) => leaders.slice(i + 1).forEach((m) => { if (side(l.a, l.b, m.a) * side(l.a, l.b, m.b) < 0 && side(m.a, m.b, l.a) * side(m.a, m.b, l.b) < 0) hits.push(`leaders cross at ${l.a.x.toFixed(2)}, ${l.a.y.toFixed(2)}`); }));
    expect(hits).toEqual([]);
  });
});
