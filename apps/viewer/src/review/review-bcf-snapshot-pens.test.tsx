/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The thumbnail of a comment's pin (`snapshot.ts`) on a sheet whose heavy view is still with the pens worker
 * (`components/viewer/sheets/pens-on-paper.ts`). The worker here never answers. The picture is taken once the paper has the
 * view's lines and holds the pens the same sheet has where no worker runs; a paper whose lines never come gets no picture.
 */
import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanup, render, waitFor } from '@/test/render.js';
import { heldWorker } from '@/test/pens-worker-fixture.js';
import { clearHeavySheet, hasPens, heavySheet, linePens, redraw } from '@/test/pens-export-fixture.js';
import { onPaper } from '@/test/review-bcf-fixture';
import { WallSheet } from '@/components/viewer/wall/WallSheet';
import { setPensWorkerForTests } from '@/components/viewer/sheets/pens-ahead';
import type { ProjectSheet } from '@/project/types';
import type { ReviewComment } from './types';
import { pinSnapshots } from './snapshot';

// A 1 x 1 PNG.
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

let sheet: ProjectSheet;
let restore: (() => void) | null = null;
const pin = (): ReviewComment => ({ ...onPaper, id: 'c1', sheetId: sheet.id, x: 200, y: 150 });

beforeEach(() => { sheet = heavySheet(); });
afterEach(() => {
  cleanup();
  restore?.();
  restore = null;
  clearHeavySheet();
  document.body.innerHTML = '';
});

/** The texts handed to the drawing of the thumbnails of the sheet's one pin. */
async function pictured(): Promise<string[]> {
  const drawn: string[] = [];
  await pinSnapshots([pin()], [sheet], async (text) => { drawn.push(text); return PNG; });
  return drawn;
}

/** The text pictured for the pin where no worker runs: the sheet's lines merged on the page, as before the pens worker. */
async function onThePage(): Promise<string | undefined> {
  const back = setPensWorkerForTests(null);
  try {
    render(<WallSheet sheet={sheet} width={1000} />);
    return (await pictured())[0];
  } finally {
    cleanup();
    back();
  }
}

describe('the thumbnail of a pin on a sheet whose heavy view waits for the pens worker', () => {
  it('is taken once the pens are drawn, with the pens the sheet has with no worker', async () => {
    const expected = linePens(await onThePage());
    assert.ok(hasPens(expected), 'the sheet has its cut and seen pens');

    redraw();
    const held = heldWorker();
    restore = setPensWorkerForTests(() => held.worker);
    const ui = render(<WallSheet sheet={sheet} width={1000} />);
    assert.equal(held.posts.length, 1, 'the view went to the worker');
    assert.ok(ui.querySelector('[data-pens-pending]'), 'and its viewport waits for the answer');
    const got: { texts?: string[] } = {};
    void pictured().then((texts) => { got.texts = texts; });
    await waitFor(() => got.texts !== undefined, 'the thumbnail was taken once the pens were drawn');
    assert.equal(got.texts?.length, 1);
    assert.deepEqual(linePens(got.texts?.[0]), expected);
  });

  it('is left out, the drawing never asked for, for a paper whose marks do not clear', async () => {
    // A paper that stays marked whatever is merged: no view of it is with the worker.
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('data-sheet-id', sheet.id);
    svg.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'g')).setAttribute('data-pens-pending', 'true');
    document.body.appendChild(svg);
    let asked = 0;
    const shots = await pinSnapshots([pin()], [sheet], async () => { asked++; return PNG; }, document, 40);
    assert.equal(shots.size, 0);
    assert.equal(asked, 0);
  });
});
