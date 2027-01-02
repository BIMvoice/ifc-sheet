/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, expect, it } from 'vitest';
import type { ElevationDirection, ProjectSheet, ProjectView } from '../document.js';
import { tableMeasure } from '../dimall/measure.js';
import type { DraftEntity, Pt } from '../draft-types.js';
import { crossReferenceMarks, viewsNamedOnPlan } from './plan.js';
import { boxesOverlap, boxOfPoints, labelObstacleBoxes, obstacleBoxes, type CrossRefBox, type DrawnPlan } from './boxes.js';

const plan = (id: string, elevation: number): ProjectView => ({ id, kind: 'plan', name: id, createdAt: 0, scale: 100, cutHeight: 1.2, level: { name: id, elevation, storeyGlobalIds: [] } });

/** The four walls of a room from (x0, y0) to (x1, y1) on the plan, as the app makes them (`interior-elevations.ts`): a plane 0.05 m inside the far wall, looking at the face. */
function walls(room: string, x0: number, y0: number, x1: number, y1: number, floor = 0, top = 2.5): ProjectView[] {
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const wall = (direction: ElevationDirection, out: Pt, face: Pt, half: number, deep: number): ProjectView => {
    const front = out.y !== 0, s = front ? 1 : -1, depth = deep - 0.05;
    const n = { x: s * out.x, y: s * out.y }, at = { x: face.x - out.x * depth, y: face.y - out.y * depth };
    return {
      id: `${room}-${direction}`, kind: 'elevation', name: `${room} ${direction}`, createdAt: 0, direction, viewDepth: depth + 0.3,
      interior: {
        room, crop: { min: { x: -half, y: floor }, max: { x: half, y: top } },
        plane: { axis: front ? 'front' : 'side', offset: front ? at.y : at.x, flipped: front, custom: { normal: [n.x, 0, n.y], distance: at.x * n.x + at.y * n.y, pickedAt: [at.x, 0, at.y], tangent: [-n.y, 0, n.x], bitangent: [0, 1, 0] } },
      },
    };
  };
  const w = (x1 - x0) / 2, h = (y1 - y0) / 2;
  return [wall('north', { x: 0, y: -1 }, { x: cx, y: y0 }, w, 2 * h), wall('east', { x: 1, y: 0 }, { x: x1, y: cy }, h, 2 * w), wall('south', { x: 0, y: 1 }, { x: cx, y: y1 }, w, 2 * h), wall('west', { x: -1, y: 0 }, { x: x0, y: cy }, h, 2 * w)];
}
const sheet = (number: string, views: readonly ProjectView[]): ProjectSheet => ({ id: number, number, name: number, createdAt: 0, paper: 'A2', orientation: 'landscape', viewports: views.map((v, i) => ({ id: `${number}-${i}`, viewId: v.id, x: 50 + i * 100, y: 200, scale: 50, width: 0, height: 0 })) }) as ProjectSheet;

const BOUNDS = { min: { x: 0, y: 0 }, max: { x: 12, y: 10 } };
const marks = (view: ProjectView, views: ProjectView[], sheets: ProjectSheet[], drafts: DraftEntity[] = [], extra: { symbols?: CrossRefBox[]; turn?: number; drawn?: DrawnPlan } = {}): DraftEntity[] =>
  crossReferenceMarks({ drafts, view, views, sheets, groundPlanId: 'ground', bounds: BOUNDS, viewportScale: 100, measure: tableMeasure, ...extra });
const textsOf = (ds: readonly DraftEntity[]): string[] => ds.flatMap((d) => (d.shape.type === 'text' ? [d.shape.text] : []));
const boxesOf = (ds: readonly DraftEntity[]): CrossRefBox[] => ds.flatMap((d) => {
  const s = d.shape;
  return s.type === 'hatch' ? [boxOfPoints(s.loops.flat())] : s.type === 'circle' ? [{ x0: s.c.x - s.r, y0: s.c.y - s.r, x1: s.c.x + s.r, y1: s.c.y + s.r }] : obstacleBoxes([d], tableMeasure);
});
const within = (b: CrossRefBox, x0: number, y0: number, x1: number, y1: number): boolean => b.x0 > x0 && b.y0 > y0 && b.x1 < x1 && b.y1 < y1;
const tag = (x: number, y: number): DraftEntity => ({ id: 'tag', viewId: 'ground', layerId: '0', params: {}, shape: { type: 'text', p: { x, y }, text: 'Kitchen', height: 0.25, rotation: 0 } });

const ground = plan('ground', 0), upper = plan('upper', 2.8);

describe('the marks of interior elevations on a plan', () => {
  it('stand in their room, an arrow toward each wall with its number and sheet, and none meets another', () => {
    const room = walls('kitchen', 1, 1, 7, 6), views = [ground, upper, ...room];
    const made = marks(ground, views, [sheet('A-401', room)]);
    expect(textsOf(made)).toEqual(['1 / A-401', '2 / A-401', '3 / A-401', '4 / A-401']);
    expect(boxesOf(made).every((b) => within(b, 1, 1, 7, 6))).toBe(true);
    const labels = boxesOf(made.filter((d) => d.shape.type === 'text'));
    labels.forEach((a, i) => labels.slice(i + 1).forEach((b) => expect(boxesOverlap(a, b, 0)).toBe(false)));
    // The tip is the first point of an arrow: north is up the sheet, a smaller y.
    const c = made.flatMap((d) => (d.shape.type === 'circle' ? [d.shape.c] : []))[0]!;
    const ways = made.flatMap((d) => (d.shape.type === 'hatch' ? [d.shape.loops[0]![0]!] : [])).map((t) => [Math.sign(Math.round((t.x - c.x) * 100)), Math.sign(Math.round((t.y - c.y) * 100))]);
    expect(ways).toEqual([[0, -1], [1, 0], [0, 1], [-1, 0]]);
  });

  it('have an arrow only for a wall whose drawing is on a sheet', () => {
    const room = walls('kitchen', 1, 1, 7, 6);
    expect(textsOf(marks(ground, [ground, ...room], [sheet('A-401', room.slice(1, 3))]))).toEqual(['1 / A-401', '2 / A-401']);
  });

  it('keep clear of the name of the room and a door swing, and in a small room name the sheet once', () => {
    const room = walls('office', 1, 1, 4.2, 4.7), name = tag(2.2, 2.4), door: CrossRefBox = { x0: 2, y0: 3.7, x1: 2.9, y1: 4.7 }, cupboard: CrossRefBox = { x0: 1, y0: 1, x1: 4.2, y1: 1.8 };
    const made = marks(ground, [ground, ...room], [sheet('A-401', room)], [name], { symbols: [door, cupboard] });
    expect(textsOf(made)).toEqual(['1', '2', '3', '4', 'A-401']);
    const inTheWay = [door, cupboard, ...labelObstacleBoxes([name], tableMeasure, 1)];
    for (const b of boxesOf(made)) {
      expect(within(b, 1, 1, 4.2, 4.7)).toBe(true);
      expect(inTheWay.some((o) => boxesOverlap(b, o, 0))).toBe(false);
    }
  });

  it('are not printed on a column the plan cuts', () => {
    const room = walls('kitchen', 1, 1, 7, 6), views = [ground, ...room], sheets = [sheet('A-401', room)];
    const outer = [{ x: 3.8, y: 3.3 }, { x: 4.2, y: 3.3 }, { x: 4.2, y: 3.7 }, { x: 3.8, y: 3.7 }];
    const drawn: DrawnPlan = { lines: [], cutPolygons: [{ ifcType: 'IfcColumn', polygon: { outer } }, { ifcType: 'IfcSlab', polygon: { outer: [{ x: 0, y: 0 }, { x: 12, y: 0 }, { x: 12, y: 10 }] } }] };
    const on = (ds: DraftEntity[]): boolean => boxesOf(ds).some((b) => boxesOverlap(b, boxOfPoints(outer), 0));
    expect(on(marks(ground, views, sheets))).toBe(true);
    expect(on(marks(ground, views, sheets, [], { drawn }))).toBe(false);
  });

  it('are clear of the lines drawn in the room, a beam above or a stair, unless the lines leave no place', () => {
    const room = walls('kitchen', 1, 1, 7, 6), views = [ground, ...room], sheets = [sheet('A-401', room)];
    const row = (y: number) => ({ line: { start: { x: 1, y }, end: { x: 7, y } } });
    const beam = [row(3.5), { line: { start: { x: 1, y: 1 }, end: { x: 7, y: 6 } } }];
    const made = marks(ground, views, sheets, [], { drawn: { cutPolygons: [], lines: beam } });
    expect(textsOf(made)).toHaveLength(4);
    for (const b of boxesOf(made)) {
      expect(b.y0 > 3.5 || b.y1 < 3.5).toBe(true);
      const side = [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]].map(([x, y]) => Math.sign((y! - 1) * 6 - (x! - 1) * 5));
      expect(new Set(side).size).toBe(1);
    }
    const tiles = Array.from({ length: 60 }, (_, i) => row(1 + i / 12));
    expect(marks(ground, views, sheets, [], { drawn: { cutPolygons: [], lines: tiles } })).toEqual(marks(ground, views, sheets));
  });

  it('stand beside the building when the room is too small, with a leader that ends in it', () => {
    const room = walls('store', 3, 3, 4, 4);
    const made = marks(ground, [ground, ...room], [sheet('A-401', room)]);
    const leader = made.flatMap((d) => (d.shape.type === 'line' ? [d.shape] : []));
    expect(leader).toHaveLength(1);
    expect(leader[0]!.b.x > 3 && leader[0]!.b.x < 4 && leader[0]!.b.y > 3 && leader[0]!.b.y < 4).toBe(true);
    for (const b of boxesOf(made.filter((d) => d.shape.type === 'text' || d.shape.type === 'hatch'))) expect(boxesOverlap(b, { x0: 0, y0: 0, x1: 12, y1: 10 }, 0)).toBe(false);
  });

  it('are on the plan of the room\'s own storey only, a hall two storeys high on its own floor', () => {
    const hall = walls('hall', 1, 1, 7, 6, 0, 5.4), attic = walls('attic', 1, 1, 7, 6, 2.8, 5.4), views = [ground, upper, ...hall, ...attic];
    const sheets = [sheet('A-401', hall), sheet('A-402', attic)];
    expect(textsOf(marks(ground, views, sheets)).every((t) => t.endsWith('A-401'))).toBe(true);
    expect(textsOf(marks(upper, views, sheets))).toEqual(['1 / A-402', '2 / A-402', '3 / A-402', '4 / A-402']);
    expect(viewsNamedOnPlan('ground', [], views)).toEqual(hall.map((v) => v.id).sort());
    expect(viewsNamedOnPlan('upper', [], views)).toEqual(attic.map((v) => v.id).sort());
  });

  it('leave the facades\' marks where they are without them', () => {
    const facades = (['north', 'south'] as const).map((direction): ProjectView => ({ id: `f-${direction}`, kind: 'elevation', name: direction, createdAt: 0, direction }));
    const room = walls('kitchen', 1, 1, 7, 6), sheets = [sheet('A-201', facades), sheet('A-401', room)];
    const alone = marks(ground, [ground, ...facades], sheets), both = marks(ground, [ground, ...facades, ...room], sheets);
    expect(alone).not.toHaveLength(0);
    expect(both.filter((d) => d.id.includes(':elevation:f-'))).toEqual(alone);
  });

  it('split by sheet where a symbol for two sheets does not fit', () => {
    const room = walls('office', 1, 1, 2.3, 2.3);
    const made = marks(ground, [ground, ...room], [sheet('A-401', room.slice(0, 3)), sheet('A-402', room.slice(3))]);
    expect(made.filter((d) => d.shape.type === 'circle').length).toBeGreaterThan(1);
    expect(textsOf(made).join(' ')).toMatch(/A-401.*A-402/);
  });

  it('follow a plan turned square to its building', () => {
    const turn = Math.PI / 6, c = Math.cos(turn), s = Math.sin(turn), room = walls('kitchen', 1, 1, 7, 6);
    const corners = [[1, 1], [7, 1], [7, 6], [1, 6]].map(([x, z]) => ({ x: x! * c - z! * s, y: x! * s + z! * c }));
    const box = boxOfPoints(corners);
    const made = marks(ground, [ground, ...room], [sheet('A-401', room)], [], { turn });
    expect(textsOf(made)).toHaveLength(4);
    expect(boxesOf(made).every((b) => within(b, box.x0, box.y0, box.x1, box.y1))).toBe(true);
  });
});
