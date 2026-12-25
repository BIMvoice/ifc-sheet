/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The safe fixes of the drawing check on the annotated AC20-FZK-Haus (#994) with two figures dragged (`annotated-faults.fixture.ts`): check,
 * fix, check. The figure dragged far from its line goes back to its place; the one over a wall outline and "7.11", whose place a room name
 * takes, have no safe fix and stay listed; and the second check holds no fault the first did not.
 */

import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { DRAGGED_FAULTS, DRAGGED_LEFT, dragFigures } from './annotated-faults.fixture.js';
import { drawnForCheck, type DrawnForCheck } from './cli-check-drawings.js';
import { checkDrawings, countFaults } from './drawing-check.js';
import { fixDrawings, newFaults, type FixDrawingsResult } from './drawing-fix.js';

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found: run `pnpm fixtures`' : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the safe fixes test on FZK: ${missing}`);

describe.skipIf(missing !== null)('the safe fixes of the drawing check on the annotated FZK house', () => {
  let result: FixDrawingsResult;
  let drawn: DrawnForCheck;
  beforeAll(async () => {
    const first = await drawnForCheck({ model: FZK, annotate: 'all', includeFarElements: false }, { stdout: () => undefined, stderr: () => undefined });
    if (typeof first === 'number') throw new Error(`the drawing failed with ${first}`);
    const drafts = dragFigures(first.drafts);
    drawn = { ...first, drafts, sheets: await first.redraw(drafts) };
    result = await fixDrawings({ drafts: drawn.drafts, sheets: drawn.sheets, redraw: drawn.redraw });
  }, 300_000);

  it('marks the far figure as safely fixable and the figure over the wall outline as not', () => {
    const far = result.before.filter((f) => f.kind === 'long-leader').sort((a, b) => a.value! - b.value!);
    const [cut] = result.before.filter((f) => f.kind === 'text-over-cut');
    expect(far.map((f) => [f.items[0].text, f.safeFix, f.fix?.do])).toEqual([['5.45', true, 'default-figure-place']]);
    expect(cut.safeFix).toBe(false);
  });

  it('puts the figure back: the second check lists the faults of the first but the fixed one, and no new one', async () => {
    expect(result.changes.map((c) => [c.kind, c.do])).toEqual([['long-leader', 'default-figure-place']]);
    expect(result.reverted).toEqual([]);
    expect(countFaults(result.before).byKind).toEqual(DRAGGED_FAULTS);
    expect(countFaults(result.after).byKind).toEqual(DRAGGED_LEFT);
    expect(newFaults(result.before, result.after)).toEqual([]);
    // What the result says is what the drawing holds: the fixed drafts, drawn again, check to the same list.
    expect(checkDrawings(await drawn.redraw(result.drafts)).map((f) => f.kind)).toEqual(['text-over-cut']);
  });

  it('changes one draft only: the figure of that dimension, its `textAt` dropped', () => {
    const [change] = result.changes;
    const changed = result.drafts.filter((d, i) => JSON.stringify(d) !== JSON.stringify(drawn.drafts[i]));
    expect(changed.map((d) => d.id)).toEqual([change.entity]);
    expect(changed[0].shape).not.toHaveProperty('textAt');
  });
});
