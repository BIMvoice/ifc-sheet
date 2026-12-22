/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The facts of the model behind "What the model lacks" are read once per state of the models (`heldModelFacts`).
 * While a set is issued the list is asked again and again for reasons that are not the model's (the project's sheets
 * and revisions change, the list is mounted again), and each time it walked every element of every model: about
 * 1.3 s of a large model's issue. Counted here by the reads, not by a clock.
 */
import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { act } from 'react';
import { advance, cleanup, render } from '@/test/render.js';
import { resetProject, setIncludeFarElements, useProjectStore } from '@/project/project-store';
import { useViewerStore } from '@/store';
import { parseStep } from '@/test/properties-panel-harness.js';
import { ReadinessList } from '@/components/viewer/sheets/ReadinessList';
import type { SetSkin } from '@/components/viewer/sheets/set-skin';
import { modelReadiness } from './readiness';
import { describeMissing } from './readiness-say';
import { currentModelFacts, heldModelFacts, setModelFactsReaderForTests } from './readiness-read';

const skin = { note: 'note', heading: 'heading' } as unknown as SetSkin;
const text = (el: HTMLElement) => el.textContent ?? '';
let ifcDataStore: Awaited<ReturnType<typeof parseStep>>;
let reads = 0;
let restore: (() => void) | null = null;

const showModel = () => useViewerStore.setState({ models: new Map([['m', { ifcDataStore, name: 'bloc-p4.ifc' }]]) } as never);

beforeEach(async () => {
  resetProject();
  ifcDataStore ??= await parseStep(new Uint8Array(readFileSync(new URL('../../public/samples/bloc-p4.ifc', import.meta.url))));
  showModel();
  reads = 0;
  restore = setModelFactsReaderForTests(() => { reads++; return currentModelFacts(); });
});
afterEach(() => {
  cleanup();
  restore?.();
  restore = null;
  useViewerStore.setState({ models: new Map() } as never);
});

/** What an issue does to the project while it runs: the sheets and the revisions are written again, the model is not touched. */
async function progress(times: number): Promise<void> {
  for (let i = 0; i < times; i++) {
    act(() => useProjectStore.setState((s) => ({ sheets: [...s.sheets], revisions: [...(s.revisions ?? [])] })));
    await advance(5);
  }
}

describe('the model\'s facts behind the readiness list', () => {
  it('are read once while the project changes around them and the list is mounted again', async () => {
    const first = text(render(<ReadinessList skin={skin} />));
    assert.equal(reads, 1, 'a list that appears reads the facts');
    // The list says what a fresh read of the model gives: every finding of it, or that nothing is missing.
    assert.ok(first.length > 0, 'the list is drawn');
    for (const finding of modelReadiness(currentModelFacts())) assert.ok(first.includes(describeMissing(finding)), `${describeMissing(finding)} in: ${first}`);

    await progress(12);
    assert.equal(reads, 1, 'twelve changes of the project: no further read');

    // The list mounted again (the drawer's section opened, the intro shown again) asks for the facts in its first render.
    cleanup();
    const again = render(<ReadinessList skin={skin} />);
    await progress(3);
    assert.equal(reads, 1, 'a second list reads nothing');
    assert.equal(text(again), first, 'and says the same');
  });

  it('are read again when the model changes: an edit, another model, the framing choice', async () => {
    const list = render(<ReadinessList skin={skin} />);
    assert.equal(reads, 1);

    act(() => useViewerStore.setState((s) => ({ mutationVersion: s.mutationVersion + 1 })));
    await advance(5);
    assert.equal(reads, 2, 'an edit');

    act(() => showModel());
    await advance(5);
    assert.equal(reads, 3, 'the models');

    act(() => setIncludeFarElements(true));
    await advance(5);
    assert.equal(reads, 4, 'the framing choice');

    await progress(4);
    assert.equal(reads, 4, 'and held again after');
    assert.ok(text(list).length > 0);
  });

  it('are the facts of a fresh read', () => {
    assert.deepEqual(heldModelFacts(), currentModelFacts());
    assert.equal(heldModelFacts(), heldModelFacts(), 'the same object while nothing changed');
    assert.equal(reads, 1);
  });
});
