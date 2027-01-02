/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A section the set proposed is a symbol on the ground plan, where a person can drag it, and a line the engine derives on every other
 * plan. Both are the same mark on the sheet: the same letters, the same pens, the same thick ends, the reference as far from its letter.
 */

import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { crossReferenceMarks, SECTION_LINK, type MarkStyle } from '@bimvoice/ifcsheet';
import { addProjectSheet, resetProject, syncProjectWithModels, useProjectStore } from '@/project/project-store';
import type { PlanProjectView, ProjectSheet } from '@/project/types';
import { clearDraftHistory } from './draft-store';
import { createProposedSection } from './section-create';
import { redrawSymbol } from './section-link';
import { textWidthEm } from './text-width';
import type { DraftEntity } from './types';

const state = () => useProjectStore.getState();
const proposal = { key: 'room-Hall', label: 'Through Hall', through: 'Hall', a: { x: 3, z: -1 }, b: { x: 3, z: 11 }, side: { x: 4, z: 5 } };

/** What a sheet prints of the section on `plan`: each part's kind, length, pen and letter height, with no regard to where the mark stands. */
function printed(plan: PlanProjectView, sheets: ProjectSheet[], markStyle: MarkStyle, only?: DraftEntity[]): string[] {
  const own = only ?? state().drafts.filter((d) => d.viewId === plan.id);
  const marks = crossReferenceMarks({
    drafts: own, view: plan, views: state().views, sheets, groundPlanId: undefined, bounds: { min: { x: 0, y: 0 }, max: { x: 12, y: 10 } },
    viewportScale: 100, markStyle, measure: { widthOf: textWidthEm, frame: { up: -1, right: 1 } },
  });
  const parts = [...own.filter((d) => d.params[SECTION_LINK]), ...marks];
  // The first line is the cut line, whose length is where the ends stand, not how the mark looks.
  let cut = true;
  const rows = parts.map(({ shape: s, params }) => {
    const pen = `${params['o.lineType'] ?? '-'} ${params['o.lineWeight'] ?? '-'}`;
    if (s.type === 'line') {
      const len = params['o.lineType'] === 'dashdot' && cut ? (cut = false, 'cut') : Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y).toFixed(4);
      return `line ${len} ${pen}`;
    }
    return s.type === 'text' ? `text ${s.text} ${s.height.toFixed(4)}` : `${s.type} ${pen}`;
  });
  const at = (test: (t: string) => boolean) => parts.flatMap(({ shape: s }) => (s.type === 'text' && test(s.text) ? [s.p] : []));
  const letters = at((t) => t === 'A');
  const gaps = at((t) => t !== 'A').map((r) => Math.min(...letters.map((l) => Math.hypot(r.x - l.x, r.y - l.y))).toFixed(4));
  return [...rows, ...gaps.map((g) => `gap ${g}`)].sort();
}

beforeEach(() => {
  resetProject();
  clearDraftHistory();
  syncProjectWithModels([{ key: 'm', name: 'm' }], [{ name: 'Ground Floor', elevation: 0 }, { name: 'Level 1', elevation: 3 }]);
});

describe('the mark of a proposed section', () => {
  for (const style of ['arrow', 'circle', 'flag'] as const) {
    it(`prints the same on the plan that carries its symbol as on the plans that derive it (${style})`, () => {
      const plans = state().views.filter((v): v is PlanProjectView => v.kind === 'plan').sort((a, b) => a.level.elevation - b.level.elevation);
      const [ground, upper] = plans;
      assert.ok(ground && upper);
      const id = createProposedSection(ground, state().levels, proposal);
      assert.ok(id);
      addProjectSheet();
      const sheets = [{ ...state().sheets[0]!, number: 'A-301', viewports: [{ id: 'v', viewId: id, x: 100, y: 100, scale: 100, width: 0, height: 0, center: null }] }] as ProjectSheet[];
      // The project's mark style changed after the section was made: its symbol is redrawn in it.
      const symbol = state().drafts.filter((d) => d.params[SECTION_LINK] === id);
      const line = symbol[0]!.shape, stem = symbol[1]!.shape;
      assert.ok(line.type === 'line' && stem.type === 'line');
      const side = { x: (line.a.x + line.b.x) / 2 + stem.b.x - stem.a.x, y: (line.a.y + line.b.y) / 2 + stem.b.y - stem.a.y };
      const drawn = style === 'arrow' ? symbol : redrawSymbol(symbol, { a: line.a, b: line.b, side }, 'A', -1, style);
      assert.ok(drawn);
      const derived = printed(upper, sheets, style);
      assert.equal(derived.filter((r) => r.startsWith('text')).length, 4, 'two letters and two references');
      assert.deepEqual(printed(ground, sheets, style, drawn), derived);
    });
  }

  for (const [scale, past] of [[50, 0.325], [100, 0.65], [200, 1]] as const) {
    it(`reaches ${past} m past the building at 1:${scale}: 6.5 mm on paper, as the engine's line, and never past the proposal's own 1 m`, () => {
      const plan = state().views.find((v): v is PlanProjectView => v.kind === 'plan');
      assert.ok(plan);
      // The proposal runs 1 m past a building that stands from 0 to 10 along it.
      const id = createProposedSection({ ...plan, scale }, state().levels, proposal);
      const cut = state().drafts.find((d) => d.params[SECTION_LINK] === id)?.shape;
      assert.ok(cut?.type === 'line');
      const ends = [Math.abs(cut.a.y), Math.abs(cut.b.y)].sort((x, y) => x - y);
      assert.ok(Math.abs(ends[0]! - past) < 1e-9 && Math.abs(ends[1]! - (10 + past)) < 1e-9, `the line ends at ${ends.join(' and ')}`);
    });
  }
});
