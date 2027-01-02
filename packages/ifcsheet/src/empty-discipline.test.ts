/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, expect, it } from 'vitest';
import type { DisciplineFacts } from './discipline-rule.js';
import type { DisciplineId, ProjectLevel, ProjectView } from './document.js';
import { emptyDiscipline, emptyDisciplineWhy } from './empty-discipline.js';
import { emptyPlanNote } from './empty-plan-note.js';

/** Why a discipline plan is blank, by what the model says of LoadBearing: FALSE is an answer, a missing property is a gap. */

const LEVELS = [{ name: 'Ground', elevation: 0, storeyGlobalIds: ['g'] }, { name: 'First', elevation: 3, storeyGlobalIds: ['f'] }] as ProjectLevel[];
const plan = (discipline: DisciplineId, level = LEVELS[0]) => ({ id: 'v', kind: 'plan', name: 'Structure', level, cutHeight: 1.2, discipline, createdAt: 0 }) as unknown as ProjectView;
const el = (className: string, loadBearing: boolean | null, more: Partial<DisciplineFacts> = {}): DisciplineFacts =>
  ({ className, loadBearing, predefinedType: '', storeyElevation: 0, aggregateClass: '', hostClass: '', hostPredefinedType: '', ...more });
const ask = (facts: DisciplineFacts[], discipline: DisciplineId = 'structural') =>
  emptyDiscipline(plan(discipline), LEVELS, facts.map((_, i) => i), (id) => facts[id] ?? null, () => !facts.some((f) => f.className.startsWith('IFCWALL') && f.loadBearing));
const say = (facts: DisciplineFacts[], language = 'en', discipline: DisciplineId = 'structural') => { const why = ask(facts, discipline); return why && emptyDisciplineWhy(why, language); };

describe('why a discipline plan is blank', () => {
  const stated = Array.from({ length: 9 }, () => el('IFCWALL', false));
  it('counts the walls of its storey that are stated not load-bearing', () => {
    const facts = [...stated, el('IFCSLAB', false), el('IFCDOOR', null), el('IFCWALL', false, { storeyElevation: 3 })];
    expect(say(facts)).toBe('Nothing on this storey is marked as load-bearing (LoadBearing is FALSE on all 9 walls).');
    expect(say(facts, 'ro')).toBe('Nimic de pe acest nivel nu este marcat ca portant (LoadBearing este FALSE la 9 pereți, adică la toți).');
    expect(say([stated[0]])).toBe('Nothing on this storey is marked as load-bearing (LoadBearing is FALSE on its only wall).');
    expect(say(Array.from({ length: 20 }, () => stated[0]), 'ro')).toContain('la 20 de pereți');
  });
  it('says the property is missing where the walls of the storey leave it out', () => {
    // Another storey's wall is stated TRUE, so the silent ones here are not drawn.
    const facts = [el('IFCWALL', null), el('IFCWALL', null), el('IFCWALL', false), el('IFCWALL', true, { storeyElevation: 3 })];
    expect(say(facts)).toBe('The model does not say which walls on this storey are load-bearing (LoadBearing is missing on 2 of 3). Fill it in where the model was made.');
    expect(say(facts, 'ro')).toBe('Modelul nu spune care pereți de pe acest nivel sunt portanți (LoadBearing lipsește la 2 din 3). Completați proprietatea în programul în care a fost făcut modelul.');
  });
  it('counts a wall modelled in layers once', () => {
    expect(ask([el('IFCWALL', false), el('IFCWALL', false, { hostOffset: -1 }), el('IFCWALL', false, { hostOffset: -2 })])?.total).toBe(1);
  });
  it('says what is not there at all', () => {
    expect(say([el('IFCDOOR', null)])).toBe('This storey has no walls, slabs, columns or beams.');
    expect(say([el('IFCWALL', true)], 'en', 'roof')).toBe('The model has no roof.');
  });
  it('has no reason for a plan that draws something', () => {
    expect(ask([...stated, el('IFCCOLUMN', null)])).toBeNull();
    expect(ask([el('IFCWALL', null)])).toBeNull();
  });
  it('is what the build says of the sheet', () => {
    expect(emptyPlanNote(['A-102'], { name: 'Structure' }, 'en', ask(stated))).toBe('A-102 Structure: the plan is blank on this sheet. Nothing on this storey is marked as load-bearing (LoadBearing is FALSE on all 9 walls).');
  });
});
