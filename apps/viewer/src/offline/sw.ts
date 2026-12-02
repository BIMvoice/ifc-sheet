/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The entry of `sw.js` (#993): wires the browser's events to `worker.ts`. `vite-plugins/offline-worker.ts` bundles it
 * and puts `self.__OFFLINE__` (the manifest, or null with the kill switch on) in front of it.
 */
import { isOfflineCache, type OfflineManifest } from './config';
import { createOfflineWorker, type WorkerClient } from './worker';

interface LifeEvent extends Event { waitUntil(work: Promise<unknown>): void }
interface WorkerFetchEvent extends LifeEvent { readonly request: Request; respondWith(answer: Promise<Response>): void }
interface Scope {
  readonly __OFFLINE__: OfflineManifest | null;
  readonly registration: { unregister(): Promise<boolean> };
  readonly clients: { matchAll(options: { type: 'window'; includeUncontrolled: boolean }): Promise<readonly WorkerClient[]>; claim(): Promise<void> };
  skipWaiting(): Promise<void>;
  addEventListener(type: string, listener: (event: Event) => void): void;
}

const scope = globalThis as unknown as Scope;
const manifest = scope.__OFFLINE__;

if (manifest === null) {
  // The kill switch: take over, delete what earlier workers kept, and go. No tab is reloaded.
  scope.addEventListener('install', (e) => (e as LifeEvent).waitUntil(scope.skipWaiting()));
  scope.addEventListener('activate', (e) => (e as LifeEvent).waitUntil((async () => {
    for (const name of (await caches.keys()).filter(isOfflineCache)) await caches.delete(name);
    await scope.registration.unregister();
  })()));
} else {
  const worker = createOfflineWorker({
    origin: location.origin,
    caches,
    fetch: (input, init) => fetch(input, init),
    tabs: () => scope.clients.matchAll({ type: 'window', includeUncontrolled: true }),
    skipWaiting: () => scope.skipWaiting(),
    claim: () => scope.clients.claim(),
  }, manifest);
  scope.addEventListener('install', (e) => (e as LifeEvent).waitUntil(worker.install()));
  scope.addEventListener('activate', (e) => (e as LifeEvent).waitUntil(worker.activate()));
  scope.addEventListener('message', (e) => {
    const { data, ports } = e as MessageEvent;
    (e as LifeEvent).waitUntil(worker.message(data, ports[0]));
  });
  scope.addEventListener('fetch', (e) => {
    const event = e as WorkerFetchEvent;
    const answer = worker.respond(event.request);
    if (answer) event.respondWith(answer);
  });
}
