/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The offline worker end to end against an in-memory cache and a host that can go away (#993). */

import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cacheNameOf, MSG_ACTIVATE, MSG_WHICH_BUILD, type OfflineManifest } from './config.js';
import { createOfflineWorker, type WorkerClient, type WorkerHost } from './worker.js';

const ORIGIN = 'https://sheet.example';
const key = (r: RequestInfo | URL): string => new URL(r instanceof Request ? r.url : String(r), ORIGIN).href;

class MemoryCaches {
  readonly all = new Map<string, Map<string, Response>>();
  private view(name: string) {
    const store = this.all.get(name) ?? new Map<string, Response>();
    this.all.set(name, store);
    return {
      match: async (r: RequestInfo | URL) => store.get(key(r))?.clone(),
      put: async (r: RequestInfo | URL, res: Response) => { store.set(key(r), res); },
    };
  }
  open = async (name: string) => this.view(name);
  keys = async () => [...this.all.keys()];
  delete = async (name: string) => this.all.delete(name);
  match = async (r: RequestInfo | URL) => {
    for (const store of this.all.values()) { const hit = store.get(key(r)); if (hit) return hit.clone(); }
    return undefined;
  };
}

const ISOLATED = { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'credentialless' };
const pageOf = (build: string): Response => new Response(`<head><meta name="ifcsheet-build" content="${build}"></head>`, { headers: { 'content-type': 'text/html', ...ISOLATED } });
const manifestOf = (build: string, files = [`/assets/main-${build}.js`, '/assets/shared.js']): OfflineManifest => ({ build, files, hashedPrefix: '/assets/', iconFontCss: null });

let store: MemoryCaches;
let deployed: string;
let online: boolean;
let fetched: string[];
let answer: (path: string) => Response | null;
let tabs: WorkerClient[];

function host(): WorkerHost {
  return {
    origin: ORIGIN,
    caches: store as unknown as CacheStorage,
    async fetch(input) {
      if (!online) throw new TypeError('Failed to fetch');
      const path = new URL(key(input)).pathname;
      fetched.push(path);
      const own = answer(path);
      if (own) return own;
      if (path === '/') return pageOf(deployed);
      return new Response(`code of ${path}`, { headers: { 'content-type': 'text/javascript', ...ISOLATED } });
    },
    tabs: async () => tabs,
    skipWaiting: async () => {},
    claim: async () => {},
  };
}
const worker = (build: string, files?: string[]) => createOfflineWorker(host(), manifestOf(build, files));
const get = (path: string, mode: RequestMode = 'cors'): Request => {
  const r = new Request(ORIGIN + path);
  Object.defineProperty(r, 'mode', { value: mode });
  return r;
};
const tabRunning = (build: string): WorkerClient => ({
  postMessage: (message, transfer) => {
    if ((message as { type: string }).type === MSG_WHICH_BUILD) (transfer?.[0] as MessagePort).postMessage({ build });
  },
});

beforeEach(() => {
  store = new MemoryCaches();
  deployed = '1';
  online = true;
  fetched = [];
  answer = () => null;
  tabs = [];
});

describe('the offline worker', () => {
  it('opens the page and its files offline, with the headers that isolate the page', async () => {
    const w = worker('1');
    await w.install();
    online = false;
    const page = await w.respond(get('/?model=x', 'navigate'));
    assert.match(await page!.clone().text(), /content="1"/);
    for (const [name, value] of Object.entries(ISOLATED)) assert.equal(page!.headers.get(name), value);
    assert.equal(await (await w.respond(get('/assets/main-1.js')))!.text(), 'code of /assets/main-1.js');
    assert.equal((await w.respond(get('/assets/main-1.js')))!.headers.get('cross-origin-embedder-policy'), 'credentialless');
  });

  it('takes the deployed page while online, and its own build\'s page offline: never another\'s', async () => {
    const w = worker('1');
    await w.install();
    deployed = '2';
    assert.match(await (await w.respond(get('/', 'navigate')))!.text(), /content="2"/);
    online = false;
    assert.match(await (await w.respond(get('/', 'navigate')))!.text(), /content="1"/);
  });

  it('shows the kept page when the server fails, and the server\'s own answer otherwise', async () => {
    const w = worker('1');
    await w.install();
    answer = (path) => (path === '/' ? new Response('down', { status: 503 }) : null);
    assert.match(await (await w.respond(get('/', 'navigate')))!.text(), /content="1"/);
    answer = (path) => (path === '/' ? new Response('no', { status: 403 }) : null);
    assert.equal((await w.respond(get('/', 'navigate')))!.status, 403);
  });

  it('stores nothing while the app runs', async () => {
    const w = worker('1');
    await w.install();
    const before = [...store.all.get(cacheNameOf('1'))!.keys()];
    for (const path of ['/api/chat', '/samples/mine.ifc', '/mcp', '/oauth/bcf/callback']) assert.equal(w.respond(get(path)), null, path);
    await w.respond(get('/', 'navigate'));
    await w.respond(get('/assets/unlisted.js'));
    assert.deepEqual([...store.all.get(cacheNameOf('1'))!.keys()], before);
  });

  it('refuses to install a half deploy and leaves no cache behind', async () => {
    deployed = '2'; // the files of build 1 are asked for, the page is already build 2's
    await assert.rejects(worker('1').install(), /another build/);
    deployed = '1';
    answer = (path) => (path === '/assets/shared.js' ? new Response('gone', { status: 404 }) : null);
    await assert.rejects(worker('1').install(), /404/);
    answer = (path) => (path === '/assets/shared.js' ? pageOf('1') : null);
    await assert.rejects(worker('1').install(), /shared\.js/);
    assert.deepEqual(await store.keys(), []);
  });

  it('copies an unchanged hashed file from the older build instead of downloading it', async () => {
    await worker('1').install();
    deployed = '2';
    fetched = [];
    await worker('2').install();
    assert.deepEqual(fetched.sort(), ['/', '/assets/main-2.js']);
  });

  it('serves an older tab its own files, and drops them only when that tab is gone', async () => {
    await worker('1').install();
    deployed = '2';
    const w = worker('2');
    await w.install();
    tabs = [tabRunning('1'), tabRunning('2')];
    await w.activate();
    online = false;
    assert.equal(await (await w.respond(get('/assets/main-1.js')))!.text(), 'code of /assets/main-1.js');
    tabs = [tabRunning('2')];
    await w.activate();
    assert.deepEqual(await store.keys(), [cacheNameOf('2')]);
  });

  it('takes over only when told to', async () => {
    let skipped = 0;
    const w = createOfflineWorker({ ...host(), skipWaiting: async () => { skipped += 1; } }, manifestOf('1'));
    await w.install();
    await w.message({ type: 'anything' }, undefined);
    assert.equal(skipped, 0);
    await w.message({ type: MSG_ACTIVATE }, undefined);
    assert.equal(skipped, 1);
  });

  it('keeps the icon font when it can, and installs without it when it cannot', async () => {
    const css = 'https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined';
    const woff = 'https://fonts.gstatic.com/s/materialsymbolsoutlined/v1/a.woff2';
    const manifest = { ...manifestOf('1'), iconFontCss: css };
    answer = (path) => (path === '/css2' ? new Response(`src: url(${woff}) format("woff2"), url(https://evil.example/x.woff2)`) : null);
    await createOfflineWorker(host(), manifest).install();
    const kept = [...store.all.get(cacheNameOf('1'))!.keys()];
    assert.ok(kept.includes(css) && kept.includes(woff));
    assert.ok(!kept.some((u) => u.includes('evil')));
    store = new MemoryCaches();
    answer = (path) => (path === '/css2' ? new Response('', { status: 500 }) : null);
    await createOfflineWorker(host(), manifest).install();
    assert.ok(await store.match('/'));
  });
});
