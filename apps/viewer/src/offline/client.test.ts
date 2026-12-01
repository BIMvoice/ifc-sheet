/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The page's side of offline use (#993): when it turns on, when it speaks, and that it never reloads on its own. */

import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createOfflineClient, readBuildInfo, type OfflineDeps, type OfflinePreference } from './client.js';
import { cacheNameOf, MSG_ACTIVATE, MSG_CLEAN, MSG_WHICH_BUILD } from './config.js';

class FakeWorker extends EventTarget {
  state = 'installed';
  readonly got: string[] = [];
  onActivate: () => void = () => {};
  constructor(readonly build: string) { super(); }
  postMessage(message: { type: string }, transfer?: MessagePort[]): void {
    this.got.push(message.type);
    if (message.type === MSG_WHICH_BUILD) transfer?.[0].postMessage({ build: this.build });
    if (message.type === MSG_ACTIVATE) this.onActivate();
  }
}
class FakeRegistration extends EventTarget {
  active: FakeWorker | null = null;
  waiting: FakeWorker | null = null;
  installing: FakeWorker | null = null;
  updates = 0;
  unregistered = false;
  update = async (): Promise<void> => { this.updates += 1; };
  unregister = async (): Promise<boolean> => { this.unregistered = true; return true; };
}
class FakeContainer extends EventTarget {
  controller: FakeWorker | null = null;
  reg: FakeRegistration | null = null;
  registered: string[] = [];
  next = new FakeRegistration();
  getRegistration = async () => (this.reg?.unregistered ? undefined : this.reg ?? undefined);
  register = async (url: string) => { this.registered.push(url); this.reg = this.next; return this.next; };
  startMessages(): void {}
}

let container: FakeContainer;
let kept: Set<string>;
let reloads: number;
let notices: number;
let preference: OfflinePreference;
let waits: number[];

function client(over: Partial<OfflineDeps> = {}) {
  return createOfflineClient({
    enabled: true,
    build: { id: '1', bytes: 90e6, download: 22e6 },
    container: container as unknown as ServiceWorkerContainer,
    caches: { keys: async () => [...kept], delete: async (n) => kept.delete(n) },
    installed: () => false,
    saveData: () => false,
    online: () => true,
    readPreference: () => preference,
    writePreference: (p) => { preference = p; },
    persist: async () => true,
    later: async (ms) => { waits.push(ms); },
    reload: () => { reloads += 1; },
    onUpdate: () => { notices += 1; },
    ...over,
  });
}

beforeEach(() => {
  container = new FakeContainer();
  kept = new Set([cacheNameOf('1')]);
  reloads = 0;
  notices = 0;
  preference = null;
  waits = [];
});

describe('offline use', () => {
  it('is not turned on by a plain visit', async () => {
    const c = client();
    await c.start();
    assert.deepEqual(container.registered, []);
    assert.equal(c.getSnapshot().status, 'off');
  });

  it('comes with the installed app, unless it was turned off or the user saves data', async () => {
    await client({ installed: () => true }).start();
    assert.deepEqual(container.registered, ['/sw.js']);
    container = new FakeContainer();
    await client({ installed: () => true, saveData: () => true }).start();
    preference = 'off';
    await client({ installed: () => true }).start();
    assert.deepEqual(container.registered, []);
  });

  it('is not offered by a copy with no build id, as the dev server is', async () => {
    const c = client({ build: null, installed: () => true });
    await c.start();
    await c.enable();
    assert.deepEqual(container.registered, []);
    assert.equal(c.getSnapshot().status, 'unavailable');
    assert.equal(readBuildInfo(null), null);
  });

  it('is ready once the files are there, and failed when the browser has cleared them', async () => {
    container.next.active = new FakeWorker('1');
    const c = client();
    await c.enable();
    assert.equal(c.getSnapshot().status, 'ready');
    kept.clear();
    const again = client();
    await again.start();
    assert.equal(again.getSnapshot().status, 'failed');
    assert.equal(container.reg!.unregistered, true);
  });

  it('lets a waiting worker of its own build take over, with no notice', async () => {
    container.reg = container.next;
    container.next.active = new FakeWorker('0');
    container.next.waiting = new FakeWorker('1');
    kept.add(cacheNameOf('0'));
    await client().start();
    assert.ok(container.next.waiting.got.includes(MSG_ACTIVATE));
    assert.equal(notices, 0);
    assert.equal(reloads, 0);
  });

  it('says once that a newer build is ready, and reloads only when asked to', async () => {
    container.reg = container.next;
    container.next.active = new FakeWorker('1');
    container.next.waiting = new FakeWorker('2');
    container.next.waiting.onActivate = () => { container.dispatchEvent(new Event('controllerchange')); };
    const c = client();
    await c.start();
    await c.checkForUpdate();
    assert.equal(notices, 1);
    assert.equal(c.getSnapshot().updateReady, true);
    assert.equal(reloads, 0);
    assert.ok(!container.next.waiting.got.includes(MSG_ACTIVATE), 'the new version waits');
    await c.applyUpdate();
    assert.ok(container.next.waiting.got.includes(MSG_ACTIVATE));
    assert.equal(reloads, 1);
  });

  it('says so when another tab moved on to a newer build, and does not reload', async () => {
    container.reg = container.next;
    container.next.active = new FakeWorker('1');
    const c = client();
    await c.start();
    container.controller = new FakeWorker('2');
    container.dispatchEvent(new Event('controllerchange'));
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(notices, 1);
    assert.equal(reloads, 0);
  });

  it('does not look for a new version without a connection', async () => {
    container.reg = container.next;
    container.next.active = new FakeWorker('1');
    const c = client({ online: () => false });
    await c.start();
    assert.equal(container.next.updates, 0);
    assert.equal(c.getSnapshot().status, 'ready');
  });

  it('asks the worker to delete older files until there are none', async () => {
    container.reg = container.next;
    container.next.active = container.controller = new FakeWorker('1');
    kept.add(cacheNameOf('0'));
    const c = client({ later: async (ms) => { waits.push(ms); if (waits.length === 2) kept.delete(cacheNameOf('0')); } });
    await c.start();
    assert.equal(container.controller.got.filter((m) => m === MSG_CLEAN).length, 2);
    assert.equal(waits.length, 2);
  });

  it('turned off, it unregisters and deletes its own caches only', async () => {
    container.reg = container.next;
    container.next.active = new FakeWorker('1');
    kept.add('someone-else');
    const c = client();
    await c.start();
    await c.disable();
    assert.equal(container.next.unregistered, true);
    assert.deepEqual([...kept], ['someone-else']);
    assert.equal(preference, 'off');
    assert.equal(c.getSnapshot().status, 'off');
  });

  it('with the kill switch on, the page removes the worker and its caches by itself', async () => {
    container.reg = container.next;
    container.next.active = new FakeWorker('1');
    await client({ enabled: false, build: null }).start();
    assert.equal(container.next.unregistered, true);
    assert.deepEqual([...kept], []);
  });
});
