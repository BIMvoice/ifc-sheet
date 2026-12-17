/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** A set is printed and bound together: every sheet of the starting set is on one paper. */

import { describe, expect, it } from 'vitest';
import { buildDrawingSet, choosePaper, groupsThatDoNotFit, viewExtent, type ModelExtent } from './drawing-set.js';
import type { ProjectView } from './document.js';

const elevation = (direction: 'south' | 'north'): ProjectView => ({ id: direction, name: direction, createdAt: 0, kind: 'elevation', direction, planeOffset: 0 } as ProjectView);
const plan = (id: string, elevationM: number): ProjectView => ({ id, name: id, createdAt: 0, kind: 'plan', level: { name: id, elevation: elevationM, storeyGlobalIds: [] }, cutHeight: 1.2 } as ProjectView);

describe('one paper for the whole starting set', () => {
  // 32 m tall: the elevations need A1 even with the gaps tightened to 15 mm (#557); 30 m now fits A2 with 19 mm gaps.
  const extent: ModelExtent = { min: { x: 0, y: 0, z: 0 }, max: { x: 22, y: 32, z: 6 } };
  const plans = [plan('p0', 0), plan('p1', 3)];
  const elevations = [elevation('south'), elevation('north')];
  const views = [...plans, ...elevations];
  const paperFor = (vs: ProjectView[]) => choosePaper([vs.map((v) => viewExtent(v, extent))]).paper;

  it('premise: the plans alone fit a smaller paper (A3, stacked) and the elevations need A1', () => {
    expect(paperFor(plans)).toBe('A3');
    expect(paperFor(elevations)).toBe('A1');
  });

  it('puts every sheet, plans included, on A1', () => {
    const sheets = buildDrawingSet({ views, extent });
    expect(sheets.length).toBeGreaterThan(1);
    expect(sheets.map((s) => s.paper)).toEqual(sheets.map(() => 'A1'));
  });

  it('still says per group whether its drawings fit the one paper', () => {
    expect(groupsThatDoNotFit(views, extent)).toEqual([]);
  });
});
