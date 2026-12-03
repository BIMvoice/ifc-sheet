/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The offline worker (#993). Bundled on its own into `sw.js` by `vite-plugins/offline-worker.ts`; it imports nothing
 * of the app. It is reached through {@link createOfflineWorker} so a test can drive it with stand-ins.
 *
 * - Install: every file of this build into this build's own cache, all or nothing. A content-hashed file that is
 *   already in an older cache is copied instead of downloaded.
 * - Pages: the network first, so an online visit always gets the deployed build. Offline, the page of THIS build.
 * - Update: a new worker waits. It takes over when a page of its own build, or the user, says so; nothing reloads.
 * - Old caches: deleted when no open tab runs their build.
 *
 * Responses are stored as the host sent them, so the COOP/COEP headers that make the page cross-origin isolated
 * (SharedArrayBuffer) come back with them.
 */
import { BUILD_META, cacheNameOf, ICON_FONT_FILE_PREFIX, isOfflineCache, MSG_ACTIVATE, MSG_CLEAN, MSG_PROGRESS, MSG_WHICH_BUILD, type OfflineManifest } from './config';
import { cachesToDelete, offlineRule, type RuleContext, type TabBuild } from './request-rules';

export interface WorkerClient { postMessage(message: unknown, transfer?: Transferable[]): void }

/** The part of ServiceWorkerGlobalScope this uses (the DOM lib has no type for it). */
export interface WorkerHost {
  origin: string;
  caches: CacheStorage;
  fetch(input: Request | string, init?: RequestInit): Promise<Response>;
  /** Every open tab of this site, controlled by a worker or not. */
  tabs(): Promise<readonly WorkerClient[]>;
  skipWaiting(): Promise<void>;
  claim(): Promise<void>;
}

/** The page of a build: kept under the site's root, whatever address it was opened at. */
const PAGE = '/';
const PARALLEL = 6;
/** Online but slow: after this long the cached page is shown instead. */
const PAGE_TIMEOUT_MS = 6000;
const TAB_ANSWER_MS = 2000;
const MATCH: CacheQueryOptions = { ignoreVary: true };

/** True when `html` is the page of `build`: a deploy that lands between two requests must not mix two builds. */
export const isPageOfBuild = (html: string, build: string): boolean => html.includes(`name="${BUILD_META}" content="${build}"`);

export function createOfflineWorker(host: WorkerHost, manifest: OfflineManifest) {
  const cacheName = cacheNameOf(manifest.build);
  const ctx: RuleContext = { origin: host.origin, files: new Set(manifest.files), hashedPrefix: manifest.hashedPrefix, iconFontCss: manifest.iconFontCss };
  const own = (): Promise<Cache> => host.caches.open(cacheName);

  async function storePage(cache: Cache): Promise<void> {
    const res = await host.fetch(PAGE, { cache: 'reload' });
    if (!res.ok || res.redirected) throw new Error(`offline: the page answered ${res.status}`);
    if (!isPageOfBuild(await res.clone().text(), manifest.build)) throw new Error('offline: the page is of another build');
    await cache.put(PAGE, res);
  }

  async function storeFile(cache: Cache, path: string): Promise<void> {
    const hashed = path.startsWith(manifest.hashedPrefix);
    if (hashed) {
      const known = await host.caches.match(path, MATCH);
      if (known) {
        await cache.put(path, known);
        return;
      }
    }
    const res = await host.fetch(path, { cache: hashed ? 'default' : 'reload' });
    // The host answers an unknown file with a 404; a page in place of a file is a misrouted deploy.
    const page = (res.headers.get('content-type') ?? '').startsWith('text/html');
    if (!res.ok || res.redirected || page) throw new Error(`offline: ${path} answered ${res.status}`);
    await cache.put(path, res);
  }

  /** The icon font is another host's: wanted, never required. */
  async function storeIconFont(cache: Cache): Promise<void> {
    if (!manifest.iconFontCss) return;
    try {
      const css = await host.fetch(manifest.iconFontCss, { mode: 'cors', credentials: 'omit' });
      if (!css.ok) return;
      const urls = [...(await css.clone().text()).matchAll(/url\((https:[^)]+)\)/g)].map((m) => m[1]).filter((u) => u.startsWith(ICON_FONT_FILE_PREFIX));
      for (const url of urls) {
        const font = await host.fetch(url, { mode: 'cors', credentials: 'omit' });
        if (!font.ok) return;
        await cache.put(url, font);
      }
      await cache.put(manifest.iconFontCss, css);
    } catch (err) {
      console.warn('[offline] the icon font could not be kept; the model tree shows no icons offline', err);
    }
  }

  async function install(): Promise<void> {
    const cache = await own();
    try {
      const queue = [...manifest.files];
      const total = queue.length;
      const tabs = await host.tabs();
      let done = 0;
      const lane = async (): Promise<void> => {
        for (let path = queue.pop(); path !== undefined; path = queue.pop()) {
          await storeFile(cache, path);
          done += 1;
          if (done % 10 === 0 || done === total) for (const tab of tabs) tab.postMessage({ type: MSG_PROGRESS, build: manifest.build, done, total });
        }
      };
      await Promise.all(Array.from({ length: PARALLEL }, lane));
      // Last: a cache never has a page without the files it needs.
      await storePage(cache);
    } catch (err) {
      await host.caches.delete(cacheName);
      throw err;
    }
    await storeIconFont(cache);
  }

  function askBuild(tab: WorkerClient): Promise<TabBuild> {
    return new Promise((resolve) => {
      const channel = new MessageChannel();
      const finish = (build: TabBuild): void => {
        clearTimeout(timer);
        channel.port1.close();
        resolve(build);
      };
      const timer = setTimeout(() => finish(null), TAB_ANSWER_MS);
      channel.port1.onmessage = (e: MessageEvent<{ build?: unknown } | null>) => finish(typeof e.data?.build === 'string' ? e.data.build : null);
      tab.postMessage({ type: MSG_WHICH_BUILD }, [channel.port2]);
    });
  }

  async function clean(): Promise<void> {
    const inUse = await Promise.all((await host.tabs()).map(askBuild));
    for (const name of cachesToDelete(await host.caches.keys(), cacheName, inUse, isOfflineCache, cacheNameOf)) await host.caches.delete(name);
  }

  async function page(request: Request): Promise<Response> {
    const cached = async (): Promise<Response | undefined> => (await own()).match(PAGE, MATCH);
    const network = host.fetch(request).then(
      // A server that fails is no better than no server; any other answer is the site's own.
      async (res) => (res.status >= 500 ? (await cached()) ?? res : res),
      async (err: unknown) => {
        const fallback = await cached();
        if (!fallback) throw err;
        console.info('[offline] no connection: the page comes from this computer', err);
        return fallback;
      },
    );
    let timer: ReturnType<typeof setTimeout> | undefined;
    const slow = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), PAGE_TIMEOUT_MS); });
    try {
      return (await Promise.race([network, slow])) ?? (await cached()) ?? (await network);
    } finally {
      clearTimeout(timer);
    }
  }

  const orNetwork = (request: Request, hit: Promise<Response | undefined>): Promise<Response> => hit.then((found) => found ?? host.fetch(request));

  /** The answer, or null to leave the request to the browser. */
  function respond(request: Request): Promise<Response> | null {
    const { pathname } = new URL(request.url);
    const rule = offlineRule({ url: request.url, method: request.method, mode: request.mode, hasRange: request.headers.has('range') }, ctx);
    switch (rule) {
      case 'bypass': return null;
      case 'page': return page(request);
      case 'build-file': return orNetwork(request, own().then((c) => c.match(pathname, MATCH)));
      case 'other-build-file': return orNetwork(request, host.caches.match(pathname, MATCH));
      case 'icon-font': return orNetwork(request, host.caches.match(request.url, MATCH));
    }
  }

  async function activate(): Promise<void> {
    await host.claim();
    await clean();
  }

  async function message(data: unknown, reply: WorkerClient | undefined): Promise<void> {
    const type = (data as { type?: unknown } | null)?.type;
    if (type === MSG_WHICH_BUILD) reply?.postMessage({ build: manifest.build });
    else if (type === MSG_ACTIVATE) await host.skipWaiting();
    else if (type === MSG_CLEAN) await clean();
  }

  return { install, activate, respond, message };
}
