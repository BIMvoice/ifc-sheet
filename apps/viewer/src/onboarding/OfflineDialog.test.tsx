/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** Help, Use offline (#993): the cost before the click, where it stands, and the one button that changes it. */

import '@/test/setup-dom.js';
import { act } from 'react';
import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanup, click, render } from '@/test/render.js';
import type { OfflineClient, OfflineSnapshot } from '@/offline/client';
import { OfflineDialog } from './OfflineDialog.js';

afterEach(() => cleanup());

function show(first: OfflineSnapshot) {
  let snapshot = first;
  const calls: string[] = [];
  const listeners = new Set<() => void>();
  const note = (name: string) => async (): Promise<void> => { calls.push(name); };
  const offline: OfflineClient = {
    build: { id: '1', bytes: 89_687_530, download: 21_704_164 },
    getSnapshot: () => snapshot,
    subscribe: (l) => { listeners.add(l); return () => { listeners.delete(l); }; },
    start: note('start'),
    checkForUpdate: note('check'),
    enable: note('enable'),
    disable: note('disable'),
    applyUpdate: note('update'),
  };
  render(<OfflineDialog open onOpenChange={() => {}} offline={offline} />);
  return { calls, become: (next: OfflineSnapshot) => act(() => { snapshot = next; for (const l of listeners) l(); }) };
}
const button = (name: string): HTMLButtonElement | undefined => [...document.querySelectorAll('button')].find((b) => b.textContent === name);
const state = (): string => document.querySelector('[data-offline-state]')?.textContent ?? '';

describe('Use offline', () => {
  it('says what it costs, and turns it on', () => {
    const { calls } = show({ status: 'off', progress: null, updateReady: false });
    assert.match(document.querySelector('[data-offline-cost]')?.textContent ?? '', /90 MB on this computer, 22 MB to download/);
    click(button('Use offline')!);
    assert.deepEqual(calls, ['enable']);
  });

  it('follows the download, then offers to stop', () => {
    const { calls, become } = show({ status: 'saving', progress: null, updateReady: false });
    become({ status: 'saving', progress: { done: 110, total: 440 }, updateReady: false });
    assert.match(state(), /25 %/);
    assert.equal(button('Use offline'), undefined);
    become({ status: 'ready', progress: null, updateReady: false });
    assert.match(state(), /opens without internet/);
    click(button('Stop using offline')!);
    assert.deepEqual(calls, ['disable']);
  });

  it('keeps the offer of a new version after its notice has left', () => {
    const { calls } = show({ status: 'ready', progress: null, updateReady: true });
    click(button('Reload')!);
    assert.deepEqual(calls, ['update']);
  });
});
