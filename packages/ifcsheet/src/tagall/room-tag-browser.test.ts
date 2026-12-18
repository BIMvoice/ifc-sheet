/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Room tags are fitted in the browser too, where there is no `process`: a debug line reading `process.env` (#1024) threw there,
 * so "Tag everything" did nothing in the app run from source, while every Node test passed.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { annotationRects } from '../dimall/annotation-rects.js';
import { tableMeasure } from '../dimall/measure.js';
import type { Pt } from '../draft-types.js';
import type { LabelElement } from '../labels/label-resolve.js';
import type { ViewElement } from '../labels/view-elements.js';
import { tagAllDrafts } from './plan.js';
import { ROOM_TYPE_ID, TAGALL_TYPES } from './types.js';

const measure = { ...tableMeasure, frame: { up: 1 as const, right: 1 as const } };
const space: LabelElement = {
  attribute: (a) => ({ Name: '1', LongName: 'Living', RoomNumber: '1', TagName: 'Living' } as Record<string, string>)[a] ?? '', className: () => 'IfcSpace', typeName: () => '',
  propertySets: () => [], quantitySets: () => [], typePropertySets: () => [], typeQuantitySets: () => [], materials: () => [], storey: () => '', lengthUnitScale: () => 1,
};
const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];

afterEach(() => vi.unstubAllGlobals());

describe('room tags without Node (#1024 debug line)', () => {
  it('fits a room tag where `process` does not exist, in a room too small for it', () => {
    // A 0.6 by 0.5 m room: its tag does not fit inside, so it is moved (the path the debug line was on).
    const [w, h] = [0.6, 0.5];
    const walls = [rect(-0.2, -0.2, w + 0.2, 0), rect(-0.2, h, w + 0.2, h + 0.2), rect(-0.2, 0, 0, h), rect(w, 0, w + 0.2, h)];
    const elements: ViewElement[] = walls.map((ring, i) => ({ renderId: i + 10, anchor: ring[0]!, ring, cut: true }));
    const [mark, room] = TAGALL_TYPES;
    let n = 0;
    vi.stubGlobal('process', undefined);
    const out = tagAllDrafts({
      elements, targets: [], rooms: [{ ring: rect(0, 0, w, h), at: 'cut', renderId: 1, guid: 'g' }], existing: [],
      placement: { viewId: 'v', layerId: 'l', textHeight: 0.25, textStyle: 'Standard', dimStyle: 'Standard', paperUnit: 0.1, locale: 'en' },
      types: { mark: mark!, room: room! }, env: { read: () => space, up: 1, styled: () => ({}), newId: () => `t${++n}` },
      reader: { sectionLink: () => null, measure }, rectsOf: annotationRects(measure), parts: { doors: false, windows: false, rooms: true },
    });
    vi.unstubAllGlobals();
    expect(out.drafts.some((d) => d.params.atype === ROOM_TYPE_ID)).toBe(true);
  });
});
