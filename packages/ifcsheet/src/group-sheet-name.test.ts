/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, expect, it } from 'vitest';
import type { DisciplineId, ProjectSheet, ProjectView } from './document.js';
import { withViewHung, type ModelExtent } from './drawing-set.js';

/** The title of the sheet a plan is hung on says which plans it holds. */

const HOUSE: ModelExtent = { min: { x: 0, y: 0, z: 0 }, max: { x: 12, y: 6, z: 10 } };
const plan = (id: string, discipline?: DisciplineId): ProjectView =>
  ({ id, kind: 'plan', name: id, createdAt: 0, cutHeight: 1.2, level: { name: 'EG', elevation: 0, storeyGlobalIds: [] }, ...(discipline ? { discipline } : {}) }) as ProjectView;
const hang = (sheets: ProjectSheet[], views: ProjectView[], view: ProjectView): ProjectSheet[] => withViewHung(sheets, views, view, HOUSE)!.sheets;

describe('the title of a sheet a plan is hung on', () => {
  it('names the structural, foundation or roof plans it holds, and floor plans otherwise', () => {
    const title = (d?: DisciplineId): string => { const v = plan('v', d); return hang([], [v], v)[0]!.name; };
    expect([title('structural'), title('foundation'), title('roof'), title()]).toEqual(['Structural plans', 'Foundation plans', 'Roof plans', 'Floor plans']);
  });

  it('stays true when a second plan joins: kept for another of its kind, floor plans for a mix', () => {
    const views = [plan('s1', 'structural'), plan('s2', 'structural'), plan('r', 'roof')];
    const one = hang([], views, views[0]!);
    expect(hang(one, views, views[1]!).map((s) => s.name)).toEqual(['Structural plans']);
    expect(hang(one, views, views[2]!).map((s) => s.name)).toEqual(['Floor plans']);
  });

  it('leaves a title a person wrote', () => {
    const views = [plan('s', 'structural'), plan('r', 'roof')];
    const one = hang([], views, views[0]!).map((s) => ({ ...s, name: 'Concrete' }));
    expect(hang(one, views, views[1]!).map((s) => s.name)).toEqual(['Concrete']);
  });
});
