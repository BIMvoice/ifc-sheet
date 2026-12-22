/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A set's floor plans (`allPlans`) over plans whose level names no storeys: a view added in memory without the list, as the
 * issued-PDF test adds its plan (`{ name: 'L0', elevation: 0 }`). `plansOfOneLevel` read the list's length and threw
 * "Cannot read properties of undefined (reading 'length')" through the PAC coverage of the permit submission. A level without the
 * list names no storey, and two such plans are one storey when their stated elevations are one, as before storeys were compared.
 */

import { describe, expect, it } from 'vitest';
import type { PlanProjectView, ProjectLevel } from './document.js';
import { allPlans } from './set-template.js';
import { plansOfOneLevel } from './view-defaults.js';

/** A plan at `elevation` whose level carries no `storeyGlobalIds`, as a view built in memory may. */
const plan = (id: string, elevation: number): PlanProjectView => ({
  id, kind: 'plan', name: id, createdAt: 0, cutHeight: 1.2, level: { name: id, elevation } as ProjectLevel,
});

describe('plans whose levels name no storeys', () => {
  it('are one plan per stated elevation, the first of each, from the lowest up', () => {
    const views = [plan('first', 3), plan('ground', 0), plan('ground again', 0.1), plan('roof', 6)];
    expect(allPlans(views).map((p) => p.id)).toEqual(['ground', 'first', 'roof']);
  });

  it('and one without the list is one storey with one that names storeys at its elevation', () => {
    const named = { ...plan('named', 0), level: { name: 'named', elevation: 0, storeyGlobalIds: ['G'] } };
    expect(plansOfOneLevel(plan('bare', 0), named)).toBe(true);
    expect(plansOfOneLevel(named, plan('bare', 3))).toBe(false);
  });
});
