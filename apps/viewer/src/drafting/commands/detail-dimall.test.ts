/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** DIMALL on a detail at 1:20 (the app's command, the engine's rule): the layers of a wall across its thickness, inside the crop. */

import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { resetProject, useProjectStore } from '@/project/project-store';
import { clearDraftHistory } from '@/drafting/draft-store.js';
import { attachDraftingView, cancelCommand, pressEnter, setPlanPartsProvider, setRoomsProvider, setViewElementsProvider, setWorkPlaneProvider, submitCommandLine, useDraftingSession } from '@/drafting/session.js';
import type { ProjectView } from '@/project/types';
import { layeredHouse } from '@bimvoice/ifcsheet/dimall-fixture';

const crop = { min: { x: -1, y: -1 }, max: { x: 2.4, y: 1.2 } };
const detail = (scale: number) => ({ id: 'view-1', kind: 'plan', scale, detail: { of: 'plan-1', ...crop, number: 1 } }) as unknown as ProjectView;

function attach(view: ProjectView): void {
  useProjectStore.setState({ views: [view] });
  attachDraftingView(null, 'down', () => []);
  // Annotation sizes are paper sizes at the view's scale: a 2.5 mm text at 1:20 is 0.05 m of drawing.
  attachDraftingView('view-1', 'down', () => [], (view as unknown as { scale: number }).scale / 100);
  setWorkPlaneProvider(() => null, () => view);
  setViewElementsProvider(() => []);
  setRoomsProvider(() => []);
  setPlanPartsProvider(() => layeredHouse());
}

const dims = () => useProjectStore.getState().drafts.flatMap((d) => (d.shape.type === 'dimension' ? [{ d, shape: d.shape }] : []));

beforeEach(() => {
  cancelCommand();
  resetProject();
  clearDraftHistory();
  useDraftingSession.setState({ selection: new Set(), history: [], lastCommandId: null });
});

describe('DIMALL on a 1:20 detail', () => {
  it('chains a layered wall across its thickness, layer by layer, and measures only inside the crop', () => {
    attach(detail(20));
    submitCommandLine('DIMALL', null);
    pressEnter();
    const lengths = dims().map(({ shape }) => +Math.hypot(shape.b.x - shape.a.x, shape.b.y - shape.a.y).toFixed(3));
    for (const layer of [0.14, 0.12, 0.04, 0.3]) assert.ok(lengths.includes(layer), `a dimension reads ${layer}`);
    // At 1:20 a chain with no room inside the crop stands past its edge (the crop stops the drawing, not its dimensions); what it measures is inside.
    for (const { shape } of dims()) {
      for (const p of [shape.a, shape.b]) assert.ok(p.x >= crop.min.x && p.x <= crop.max.x && p.y >= crop.min.y && p.y <= crop.max.y, 'measures inside the crop');
    }
  });

  it('at 1:100 a detail still refuses', () => {
    attach(detail(100));
    submitCommandLine('DIMALL', null);
    assert.equal(dims().length, 0);
    assert.ok(useDraftingSession.getState().history.some((h) => h.key === 'drafting.msg.dimAllNotOnDetail'));
  });
});
