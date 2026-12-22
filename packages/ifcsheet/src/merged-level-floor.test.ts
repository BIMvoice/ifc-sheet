/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The floor a level of two models' storeys stands at, and so the project's ±0.00: an architecture model and a structure model of
 * one building near the origin, their footprints one. The architecture's ground storey, Erdgeschoss, states Elevation 0 and stands
 * at Z 0; the structure's, EG, states Elevation 0 and stands at Z -0.15, the top of its slab. The level is named EG, its shortest
 * name, and stood at EG's floor too: the ±0.00 became -0.15, so a section's mark at the finished floor printed +0.15 where the plan
 * printed ±0.00, and LEVELALL stood its marks on the slab tops. The level now stands at the highest floor of its storeys, the
 * finished one, in both frames (`floorY` and `floorZ`), whatever the names and whichever model is read first.
 */

import { createSectionConfig } from '@ifc-lite/drawing-2d';
import { describe, expect, it } from 'vitest';
import { levelMarkAt, levelMarkFloor, projectDatum } from './level-datum.js';
import { planLevels } from './levelall/plan.js';
import { levelFloorY, levelFloorZ, levelsFromStoreys, type StoreyBuilding, type StoreyInput } from './view-defaults.js';

/** One footprint, 12 by 10 m: the two models draw one building. */
const FOOTPRINT = { min: { x: 0, z: -10 }, max: { x: 12, z: 0 } };
const ARCH: StoreyBuilding = { model: 'arch.ifc', id: 40, name: 'Haus', footprint: FOOTPRINT };
const STRUCTURE: StoreyBuilding = { model: 'structure.ifc', id: 40, name: 'Tragwerk', footprint: FOOTPRINT };
const storeys: StoreyInput[] = [
  { name: 'Erdgeschoss', elevation: 0, globalId: 'archEG', floorY: 0, floorZ: 0, building: ARCH },
  { name: 'Obergeschoss', elevation: 3, globalId: 'archOG', floorY: 3, floorZ: 3, building: ARCH },
  { name: 'EG', elevation: 0, globalId: 'strEG', floorY: -0.15, floorZ: -0.15, building: STRUCTURE },
  { name: 'OG', elevation: 3, globalId: 'strOG', floorY: 2.85, floorZ: 2.85, building: STRUCTURE },
];
/** A section across x: the drawing's y is the meshes' height. */
const plane = createSectionConfig('z', 0).plane;

describe('a level of an architecture and a structure model', () => {
  for (const [order, input] of [['architecture first', storeys], ['structure first', [...storeys].reverse()]] as const) {
    it(`stands at the finished floor, not the slab top, ${order}`, () => {
      const levels = levelsFromStoreys(input);
      // Two levels, each holding both models' storeys; the name may stay the shortest.
      expect(levels.map((l) => [l.name, [...l.storeyGlobalIds].sort(), levelFloorY(l), levelFloorZ(l)])).toEqual([
        ['OG', ['archOG', 'strOG'], 3, 3],
        ['EG', ['archEG', 'strEG'], 0, 0],
      ]);
    });

    it(`reads its ±0.00 at that floor: the plan, the section and LEVELALL print ±0.00 at the finished floor, ${order}`, () => {
      const levels = levelsFromStoreys(input);
      const ground = levels.find((l) => l.name === 'EG');
      if (!ground) throw new Error('no level EG');
      expect(projectDatum(levels)).toBe(0);
      expect(levelMarkFloor(ground, levels)).toBe(0);
      expect(levelMarkAt(plane, { x: 0, y: 0 }, null, levels)).toBeCloseTo(0, 9);
      expect(levelMarkAt(plane, { x: 0, y: 3 }, null, levels)).toBeCloseTo(3, 9);
      const { marks } = planLevels({
        levels, bounds: { x0: 0, y0: -0.5, x1: 12, y1: 6 }, existing: [], taken: [], textHeight: 0.25, paperUnit: 0.1,
        heightAt: (p) => levelMarkAt(plane, p, null, levels),
      });
      // The marks stand at the finished floors and read them; none at the slab tops.
      const floors = marks.filter((m) => m.key !== 'top').sort((a, b) => a.shape.p.y - b.shape.p.y);
      expect(floors).toHaveLength(2);
      for (const [i, at] of [0, 3].entries()) {
        expect(floors[i].shape.p.y).toBeCloseTo(at, 9);
        expect(floors[i].shape.value).toBeCloseTo(at, 9);
      }
    });
  }
});

describe('a level of two models that state different Elevations: the structure states its slab top', () => {
  // The structure's storeys state -0.15 and 2.85, where they stand; the architecture's 0 and 3. The level took its Elevation from
  // the lowest storey and its floor from the highest, so the ±0.00 read 0.15 and every mark printed 0.15 low.
  const stated: StoreyInput[] = storeys.map((s) => (s.building === STRUCTURE ? { ...s, elevation: s.elevation - 0.15 } : s));
  for (const [order, input] of [['architecture first', stated], ['structure first', [...stated].reverse()]] as const) {
    it(`takes its Elevation from the storey it stands at, so the ±0.00 is the finished floor, ${order}`, () => {
      const levels = levelsFromStoreys(input);
      expect(levels.map((l) => [l.name, l.elevation, levelFloorZ(l)])).toEqual([
        ['OG', 3, 3],
        ['EG', 0, 0],
      ]);
      expect(projectDatum(levels)).toBe(0);
      expect(levelMarkAt(plane, { x: 0, y: 0 }, null, levels)).toBeCloseTo(0, 9);
      expect(levelMarkAt(plane, { x: 0, y: 3 }, null, levels)).toBeCloseTo(3, 9);
    });
  }
});
