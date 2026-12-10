/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The strings DIMALL draws through a detail (1:50 and finer): a layered wall's chain across its thickness (the Bonsai house's
 * 0.14 + 0.12 + 0.04) and its overall thickness, a window's reveal, and on a section the sill and head from the floor.
 */

import { describe, expect, it } from 'vitest';
import { DETAIL_SCALE_MAX, isDetailScale } from './detail.js';
import { planDetailDimensions } from './detail-plan.js';
import { layeredHouse, part, rect } from './fixture.js';
import type { PlannedString } from './types.js';

const spans = (s: PlannedString) => s.points.slice(1).map((p, i) => +Math.hypot(p.x - s.points[i].x, p.y - s.points[i].y).toFixed(3));
const named = (strings: readonly PlannedString[], kind: string) => strings.filter((s) => s.key.startsWith(`${kind}:`));
const settings = { paperUnit: 0.02, textHeight: 0.05 };

describe('detail scales', () => {
  it('are 1:50 and finer', () => {
    expect([100, 50, 20, 10, 5].map(isDetailScale)).toEqual([false, true, true, true, true]);
    expect(DETAIL_SCALE_MAX).toBe(50);
  });
});

describe('a layered wall in a detail of a plan', () => {
  const detail = { crop: { min: { x: -1, y: -1 }, max: { x: 2.4, y: 1.2 } }, kind: 'plan' as const };

  it('is chained across its thickness, layer by layer, with the overall thickness on a second line', () => {
    const plan = planDetailDimensions(layeredHouse(), detail, settings);
    const south = plan.strings.filter((s) => s.key.includes(':-1,0,0,0@'));
    const layers = named(south, 'layers'), overall = named(south, 'thickness');
    expect(layers.map(spans)).toEqual([[0.14, 0.12, 0.04]]);
    expect(overall.map(spans)).toEqual([[0.3]]);
    expect(overall[0].offset).toBeGreaterThan(layers[0].offset);
  });

  it('stands every string and its figures inside a crop with room for them, and none over a wall', () => {
    const roomy = { ...detail, crop: { min: { x: -1, y: -1 }, max: { x: 2.4, y: 1.8 } } };
    const plan = planDetailDimensions(layeredHouse(), roomy, settings);
    expect(plan.strings.length).toBeGreaterThan(1);
    for (const s of plan.strings) {
      for (const p of s.points) {
        const [x, y] = [p.x + s.outward.x * (s.offset + 3 * settings.textHeight), p.y + s.outward.y * (s.offset + 3 * settings.textHeight)];
        expect(x >= roomy.crop.min.x && x <= roomy.crop.max.x && y >= roomy.crop.min.y && y <= roomy.crop.max.y, s.key).toBe(true);
      }
    }
  });

  it('at 1:20 measures inside the crop, and a string runs past it only outward, beyond the edge it stands at', () => {
    const plan = planDetailDimensions(layeredHouse(), detail, settings);
    const inside = (p: { x: number; y: number }) => p.x >= detail.crop.min.x && p.x <= detail.crop.max.x && p.y >= detail.crop.min.y && p.y <= detail.crop.max.y;
    for (const s of plan.strings) {
      expect(s.points.every(inside), s.key).toBe(true);
      // Across the string (along its line) it keeps within the crop.
      const across = (p: { x: number; y: number }) => (Math.abs(s.along.x) > 0.5 ? p.x >= detail.crop.min.x && p.x <= detail.crop.max.x : p.y >= detail.crop.min.y && p.y <= detail.crop.max.y);
      for (const p of s.points) expect(across({ x: p.x + s.outward.x * s.offset, y: p.y + s.outward.y * s.offset }), s.key).toBe(true);
    }
  });

  it('is left out at 1:50, and counted, where no end of it stands free in the crop', () => {
    const tight = { ...detail, crop: { min: { x: -0.1, y: -0.1 }, max: { x: 0.5, y: 0.5 } } };
    const plan = planDetailDimensions(layeredHouse(), tight, { ...settings, paperUnit: 0.05, textHeight: 0.125 });
    expect(named(plan.strings, 'layers')).toEqual([]);
    expect(plan.droppedStrings).toBeGreaterThan(0);
  });

  it('stands beyond the crop at 1:20 where no end of it stands free inside the crop, its points on the wall inside', () => {
    const tight = { ...detail, crop: { min: { x: -0.1, y: -0.1 }, max: { x: 0.5, y: 0.5 } } };
    const plan = planDetailDimensions(layeredHouse(), tight, settings);
    const layers = named(plan.strings, 'layers');
    expect(layers.map(spans)).toContainEqual([0.14, 0.12, 0.04]);
    const inside = (p: { x: number; y: number }) => p.x >= -0.1 && p.x <= 0.5 && p.y >= -0.1 && p.y <= 0.5;
    for (const s of layers) {
      expect(s.points.every(inside), s.key).toBe(true);
      // Its line stands past the crop's edge.
      expect(s.points.some((p) => !inside({ x: p.x + s.outward.x * s.offset, y: p.y + s.outward.y * s.offset })), s.key).toBe(true);
    }
  });
});

describe('the sill and head of a window in a detail of a section', () => {
  // A 0.3 m wall cut up its height with a window from 0.9 to 2.1 m above the floor at 0.
  const parts = [part('wall', rect(0, 0, 0.3, 0.9), rect(0, 2.1, 0.3, 3)), part('window', rect(0.1, 0.9, 0.2, 2.1))];
  const detail = { crop: { min: { x: -1, y: -0.2 }, max: { x: 1.6, y: 3.2 } }, kind: 'section' as const, floors: [0, 2.8] };

  it('measures the sill and the opening from the floor, and the head from the floor beside it', () => {
    const plan = planDetailDimensions(parts, detail, settings);
    expect(named(plan.strings, 'heights').map(spans)).toEqual([[0.9, 1.2]]);
    expect(named(plan.strings, 'head').map(spans)).toEqual([[2.1]]);
  });

  it('measures from the floor the opening stands on, not from one above it', () => {
    const plan = planDetailDimensions(parts, { ...detail, crop: { min: { x: -1, y: -0.7 }, max: { x: 1.6, y: 3.2 } }, floors: [-0.5, 1.5] }, settings);
    expect(named(plan.strings, 'heights').map(spans)).toEqual([[1.4, 1.2]]);
    expect(named(plan.strings, 'head').map(spans)).toEqual([[2.6]]);
  });

  it('takes the nearest floor below the sill when the detail shows several', () => {
    const plan = planDetailDimensions(parts, { ...detail, crop: { min: { x: -1, y: -0.7 }, max: { x: 1.6, y: 3.2 } }, floors: [-0.5, 0, 2.8] }, settings);
    expect(named(plan.strings, 'heights').map(spans)).toEqual([[0.9, 1.2]]);
  });
});
