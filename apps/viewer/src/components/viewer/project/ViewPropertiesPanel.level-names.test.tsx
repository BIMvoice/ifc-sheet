/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The view's switch for the storey names on its level marks (#979): off for a view whose marks were saved without a name, on for one that
 * has a named mark; clicking it stores the choice on the view, for all its marks, and a drawing of the view then prints the names.
 */

import '@/test/setup-dom.js';
import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanup, click, render } from '@/test/render.js';
import { resetProject, useProjectStore } from '@/project/project-store';
import type { ElevationProjectView, ProjectView } from '@/project/types';
import { levelLabel, withLevelName } from '@bimvoice/ifcsheet';
import type { DraftEntity } from '@/drafting/types';
import { ViewPropertiesPanel } from './ViewPropertiesPanel.js';

const ELEVATION: ElevationProjectView = { id: 'e', name: 'South', createdAt: 0, kind: 'elevation', direction: 'south' };
const mark = (showName?: true): DraftEntity => ({ id: 'm', viewId: 'e', layerId: '0', params: {}, shape: { type: 'level', p: { x: 0, y: 0 }, value: 2.7, height: 0.25, ...(showName ? { showName } : {}) } });
const stored = () => useProjectStore.getState().views.find((v) => v.id === 'e') as ElevationProjectView;
const levels = [{ name: 'Ground floor', elevation: 0, storeyGlobalIds: ['g0'] }, { name: 'Roof', elevation: 2.7, storeyGlobalIds: ['g1'] }];

function mount(view: ProjectView, drafts: DraftEntity[]): HTMLElement {
  resetProject();
  useProjectStore.setState({ views: [view], drafts, levels });
  return render(<ViewPropertiesPanel view={view} />);
}
const toggle = (ui: HTMLElement) => ui.querySelector<HTMLInputElement>('input[aria-label="Storey names on level marks"]');
/** What a mark of the stored view prints, as the sheet and the screen read it. */
const printed = () => levelLabel('en', withLevelName(useProjectStore.getState().drafts[0].shape as never, stored(), useProjectStore.getState().levels));

afterEach(() => cleanup());

describe('the storey names switch of a view (#979)', () => {
  it('is off for a view whose marks were saved without a name, and switching it on names them', () => {
    const ui = mount(ELEVATION, [mark()]);
    assert.equal(toggle(ui)?.checked, false);
    assert.equal(printed(), '+2.70');
    click(toggle(ui)!);
    assert.equal(stored().levelNames, true);
    assert.equal(printed(), '+2.70 Roof');
  });

  it('is on for a view with a named mark, and switching it off takes the name off every mark', () => {
    const ui = mount(ELEVATION, [mark(true)]);
    assert.equal(toggle(ui)?.checked, true);
    assert.equal(printed(), '+2.70 Roof');
    click(toggle(ui)!);
    assert.equal(stored().levelNames, false);
    assert.equal(printed(), '+2.70');
  });

  it('a storey renamed in the model is renamed on the mark', () => {
    mount(ELEVATION, [mark(true)]);
    useProjectStore.setState({ levels: [levels[0], { ...levels[1], name: 'Wall plate' }] });
    assert.equal(printed(), '+2.70 Wall plate');
  });
});
