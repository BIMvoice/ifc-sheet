/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The strings of two sides cross in an inner corner of a building: no figure of one stands on a line or a figure of the other. The
 * plan is an L whose two notch faces each have a window, slid along its wall so its strings meet the other side's at many places.
 */

import { describe, expect, it } from 'vitest';
import type { DraftEntity } from '../draft-types.js';
import { dimLayoutOptions, dimensionLayout } from '../dimension-figure.js';
import { dimStyleOf } from '../draft-look.js';
import { DEFAULT_DIM_STYLE } from '../draft-styles.js';
import { DEFAULT_TEXT_STYLE } from '../draft-look.js';
import { figureUp, layoutFacade, type FacadeString, type FigureOptions } from '../figure-layout.js';
import { styleBookOf } from '../style-fit.js';
import { dimensionDrafts } from './apply.js';
import { part, rect } from './fixture.js';
import { tableMeasure } from './measure.js';
import { planDimensions } from './plan.js';
import { layoutSides } from './sides.js';
import type { PlanPart } from './types.js';

const H = 0.25, UNIT = 0.1;
const book = styleBookOf(undefined, undefined);
const reader = { sectionLink: () => null, measure: tableMeasure };

/** An L of 0.3 m walls, 14 x 12, its north-east 7 x 6 left out: a window of 0.4 m `along` m from the corner in the notch's south face, one `up` m from it in its west face. */
function notched(along: number, up: number): PlanPart[] {
  const x = 7 + along, y = 6 + up;
  return [
    part('wall', rect(0, 0, 14, 0.3)), part('wall', rect(0, 0.3, 0.3, 12)), part('wall', rect(0.3, 11.7, 7, 12)), part('wall', rect(13.7, 0.3, 14, 6)),
    part('wall', rect(7, 5.7, x, 6)), part('wall', rect(x + 0.4, 5.7, 13.7, 6)), part('window', rect(x, 5.8, x + 0.4, 5.9)),
    part('wall', rect(6.7, 5.7, 7, y)), part('wall', rect(6.7, y + 0.4, 7, 11.7)), part('window', rect(6.8, y, 6.9, y + 0.4)),
  ];
}

const draftsOf = (parts: PlanPart[]): DraftEntity[] => {
  let id = 0;
  return dimensionDrafts(planDimensions(parts, { textHeight: H, paperUnit: UNIT }), { viewId: 'v', layerId: 'l', textHeight: H, textStyle: DEFAULT_TEXT_STYLE.id, dimStyle: DEFAULT_DIM_STYLE.id, newId: () => `d${++id}`, book, paperUnit: UNIT, reader }, []);
};

interface Box { x0: number; y0: number; x1: number; y1: number }
const meet = (a: Box, b: Box) => a.x0 < b.x1 - 1e-6 && b.x0 < a.x1 - 1e-6 && a.y0 < b.y1 - 1e-6 && b.y0 < a.y1 - 1e-6;
const side = (d: DraftEntity) => /:(.*)@/.exec(String(d.params.dimAll))![1];

/** Every figure's glyphs, as they are drawn, against the lines and glyphs of the dimensions of the other sides. */
function clashes(drafts: readonly DraftEntity[]): string[] {
  const drawn = drafts.map((d) => {
    if (d.shape.type !== 'dimension') throw new Error('a dimension');
    const l = dimensionLayout(d.shape, dimLayoutOptions(dimStyleOf(book, DEFAULT_DIM_STYLE.id), UNIT, 'en'), tableMeasure.frame);
    const along = { x: Math.abs(Math.cos(l.textAngle)), y: Math.abs(Math.sin(l.textAngle)) };
    const up = figureUp({ x: Math.cos(l.textAngle), y: Math.sin(l.textAngle) }, tableMeasure.frame.up, tableMeasure.frame.right);
    const at = d.shape.textAt ?? d.shape.at, w = tableMeasure.widthOf(l.label) * H, m = (0.3 + 0.36) * H;
    const c = { x: at.x + up.x * m, y: at.y + up.y * m };
    const [hx, hy] = [(along.x * w + Math.abs(up.x) * 0.72 * H) / 2, (along.y * w + Math.abs(up.y) * 0.72 * H) / 2];
    return { d, label: l.label, glyphs: { x0: c.x - hx, y0: c.y - hy, x1: c.x + hx, y1: c.y + hy }, lines: l.lines.slice(0, 3).map(({ a, b }): Box => ({ x0: Math.min(a.x, b.x) - 0.002, y0: Math.min(a.y, b.y) - 0.002, x1: Math.max(a.x, b.x) + 0.002, y1: Math.max(a.y, b.y) + 0.002 })) };
  });
  return drawn.flatMap((p) => drawn.filter((q) => side(q.d) !== side(p.d)).flatMap((q) => [
    ...(q.lines.some((b) => meet(p.glyphs, b)) ? [`${p.label} on a line of ${q.label}`] : []),
    ...(meet(p.glyphs, q.glyphs) ? [`${p.label} on ${q.label}`] : []),
  ]));
}

describe('the strings of two sides that cross in an inner corner', () => {
  const places = [0.5, 1, 1.4, 1.8, 2.2, 2.6, 3, 3.6];

  it('cross there: the case is a real one', () => {
    const drafts = draftsOf(notched(1.8, 2.2));
    const lines = drafts.filter((d) => ['0,1', '1,0'].includes(side(d))).map((d) => (d.shape.type === 'dimension' ? d.shape.at : { x: 0, y: 0 }));
    expect(lines.some((p) => p.x > 7 && p.y > 6)).toBe(true);
  });

  it('no figure stands on a line or a figure of the other side, wherever the windows are', () => {
    const found = places.flatMap((a) => places.flatMap((u) => clashes(draftsOf(notched(a, u))).map((c) => `windows ${a}, ${u}: ${c}`)));
    expect(found).toEqual([]);
  });
});

describe('layoutSides', () => {
  const options: FigureOptions = { height: H, sigma: 1, over: 0.6 * H };
  const string = (points: number[], offset: number): FacadeString => ({ points, offset, widths: points.slice(1).map(() => 0.5) });
  const east = { along: { x: 0, y: 1 }, outward: { x: 1, y: 0 } }, north = { along: { x: 1, y: 0 }, outward: { x: 0, y: 1 } };

  it('leaves two sides that do not come near each other as each would be alone', () => {
    const [a, b] = [string([0, 0.3, 1, 4], 2), string([0, 2, 2.2, 5], 2)];
    expect(layoutSides([{ frame: { ...north, face: 0 }, strings: [a], options }, { frame: { ...east, face: 50 }, strings: [b], options }])).toEqual([layoutFacade([a], options), layoutFacade([b], options)]);
  });

  it('slides a figure along its span off the line of the other side, and leaves the other where it is', () => {
    // The east side's string runs up at x = 2 over y 0 to 4, through the middle of the north side's span (1 to 3 at y = 2).
    const [[[p]], [[q]]] = layoutSides([{ frame: { ...north, face: 0 }, strings: [string([1, 3], 2)], options }, { frame: { ...east, face: 0 }, strings: [string([0, 7], 2)], options }]);
    expect(p).toMatchObject({ lift: 0, clear: true });
    expect(Math.abs(p.du)).toBeGreaterThan(0.25);
    expect(q).toEqual({ lift: 0, du: 0, clear: true });
  });
});
