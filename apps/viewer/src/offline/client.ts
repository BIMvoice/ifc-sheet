/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The page's side of offline use (#993): turning it on and off, knowing where it stands, and noticing a new version.
 * No React and no globals ({@link OfflineDeps}); `offline.boot.ts` wires it to the browser.
 *
 * Offline use is asked for ("Use offline" in the Help menu), or comes with the installed app. It is never turned on
 * for a plain visit: that would download the whole app for people who only look, and a worker that misbehaves stays
 * on a computer until it is replaced. Nothing here reloads the page unless the user clicked for it.
 */
import { cacheNameOf, isOfflineCache, MSG_ACTIVATE, MSG_CLEAN, MSG_PROGRESS, MSG_WHICH_BUILD, WORKER_URL } from './config';

export type OfflineStatus =
  /** The browser has no service workers, or this is not a built app (the dev server). */
  | 'unavailable'
  | 'off'
  /** Keeping the files on this computer. */
  | 'saving'
  | 'ready'
  | 'failed';

export interface OfflineSnapshot {
  status: OfflineStatus;
  progress: { done: number; total: number } | null;
  /** A newer build is on this computer and a reload opens it. */
  updateReady: boolean;
}

export interface BuildInfo {
  id: string;
  /** What the kept files take up on this computer. */
  bytes: number;
  /** About what they weigh on the way here. */
  download: number;
}

export type OfflinePreference = 'on' | 'off' | null;

export interface OfflineDeps {
  enabled: boolean;
  build: BuildInfo | null;
  container: ServiceWorkerContainer | null;
  caches: Pick<CacheStorage, 'keys' | 'delete'> | null;
  /** Opened as the installed app, not in a browser tab. */
  installed: () => boolean;
  saveData: () => boolean;
  online: () => boolean;
  readPreference: () => OfflinePreference;
  writePreference: (preference: 'on' | 'off') => void;
  /** Ask the browser not to clear what is kept when it needs room. */
  persist: () => Promise<unknown>;
  reload: () => void;
  /** Resolves after that many milliseconds. */
  later: (ms: number) => Promise<void>;
  /** A newer build is ready to open. Called once per version. */
  onUpdate: () => void;
}

/** How long a worker gets to answer or to take over before the page goes on without it. */
const ANSWER_MS = 3000;
/** When to ask the worker to delete what no tab needs, each after the one before. */
const CLEAN_AFTER_MS = [0, 15_000, 60_000, 600_000];

export function readBuildInfo(meta: Pick<HTMLMetaElement, 'content' | 'dataset'> | null): BuildInfo | null {
  if (!meta?.content) return null;
  return { id: meta.content, bytes: Number(meta.dataset.bytes) || 0, download: Number(meta.dataset.download) || 0 };
}

function askBuild(worker: ServiceWorker): Promise<string | null> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const finish = (build: string | null): void => {
      clearTimeout(timer);
      channel.port1.close();
      resolve(build);
    };
    const timer = setTimeout(() => finish(null), ANSWER_MS);
    channel.port1.onmessage = (e: MessageEvent<{ build?: unknown } | null>) => finish(typeof e.data?.build === 'string' ? e.data.build : null);
    worker.postMessage({ type: MSG_WHICH_BUILD }, [channel.port2]);
  });
}

export function createOfflineClient(deps: OfflineDeps) {
  const { container, build } = deps;
  const usable = deps.enabled && container !== null && build !== null;
  let snapshot: OfflineSnapshot = { status: usable ? 'off' : 'unavailable', progress: null, updateReady: false };
  const listeners = new Set<() => void>();
  const tracked = new WeakSet<ServiceWorkerRegistration>();
  const watched = new WeakSet<ServiceWorker>();
  let announced: string | null = null;

  const set = (patch: Partial<OfflineSnapshot>): void => {
    snapshot = { ...snapshot, ...patch };
    for (const l of listeners) l();
  };

  function announce(newBuild: string): void {
    set({ updateReady: true });
    if (announced === newBuild) return;
    announced = newBuild;
    deps.onUpdate();
  }

  /** Says offline use is ready once the files are really there; a browser may have cleared them under the worker. */
  async function announceReady(active: ServiceWorker): Promise<boolean> {
    const theirs = await askBuild(active);
    const kept = theirs !== null && ((await deps.caches?.keys()) ?? []).includes(cacheNameOf(theirs));
    if (kept) set({ status: 'ready', progress: null });
    else if (theirs !== null) {
      await removeAll();
      set({ status: 'failed', progress: null });
    }
    return kept;
  }

  /** Where the registration stands: a worker of this page's own build takes over at once, a newer one waits for the user. */
  async function settle(reg: ServiceWorkerRegistration): Promise<void> {
    if (!build) return;
    if (reg.active && snapshot.status !== 'ready' && !await announceReady(reg.active)) return;
    // While one is being installed, the one that waits is about to be replaced by it.
    if (!reg.waiting || reg.installing) return;
    const waiting = reg.waiting;
    const theirs = await askBuild(waiting);
    if (theirs === build.id) waiting.postMessage({ type: MSG_ACTIVATE });
    else if (theirs !== null) announce(theirs);
  }

  function watch(reg: ServiceWorkerRegistration, worker: ServiceWorker): void {
    if (watched.has(worker)) return;
    watched.add(worker);
    if (!reg.active) set({ status: 'saving' });
    worker.addEventListener('statechange', () => {
      if (worker.state === 'redundant' && !reg.active && snapshot.status === 'saving') set({ status: 'failed', progress: null });
      else if (worker.state === 'installed' || worker.state === 'activated') void settle(reg);
    });
  }

  function track(reg: ServiceWorkerRegistration): void {
    if (reg.installing) watch(reg, reg.installing);
    if (tracked.has(reg)) return;
    tracked.add(reg);
    reg.addEventListener('updatefound', () => { if (reg.installing) watch(reg, reg.installing); });
  }

  async function checkForUpdate(): Promise<void> {
    const reg = await container?.getRegistration('/');
    if (!usable || !reg) return;
    track(reg);
    if (deps.online()) {
      // No connection or a deploy in progress: what is here keeps working, and the next check tries again.
      await reg.update().catch((err: unknown) => console.info('[offline] could not look for a new version', err));
    }
    await settle(reg);
  }

  /**
   * Older caches go once no tab runs their build. A tab busy with a model may be too slow to answer the worker, so
   * it is asked again later while there is something to delete.
   */
  async function cleanUp(): Promise<void> {
    for (const wait of CLEAN_AFTER_MS) {
      if (wait > 0) await deps.later(wait);
      if (((await deps.caches?.keys()) ?? []).filter(isOfflineCache).length < 2) return;
      container?.controller?.postMessage({ type: MSG_CLEAN });
    }
  }

  async function register(): Promise<void> {
    if (!container) return;
    set({ status: 'saving', progress: null });
    try {
      const reg = await container.register(WORKER_URL, { scope: '/', updateViaCache: 'none' });
      track(reg);
      await settle(reg);
    } catch (err) {
      console.warn('[offline] the worker could not be registered', err);
      set({ status: 'failed', progress: null });
    }
  }

  async function removeAll(): Promise<void> {
    const reg = await container?.getRegistration('/');
    await reg?.unregister();
    for (const name of (await deps.caches?.keys()) ?? []) if (isOfflineCache(name)) await deps.caches?.delete(name);
  }

  function listen(to: ServiceWorkerContainer, buildId: string): void {
    to.addEventListener('message', (e) => {
      const data = e.data as { type?: unknown; build?: unknown; done?: unknown; total?: unknown } | null;
      if (data?.type === MSG_WHICH_BUILD) e.ports[0]?.postMessage({ build: buildId });
      if (data?.type === MSG_PROGRESS && snapshot.status === 'saving') set({ progress: { done: Number(data.done), total: Number(data.total) } });
    });
    // Another tab moved on to a newer build. This one keeps running from its own files; say that it is behind.
    to.addEventListener('controllerchange', () => {
      const now = to.controller;
      if (now) void askBuild(now).then((theirs) => { if (theirs !== null && theirs !== buildId) announce(theirs); });
    });
    to.startMessages();
  }

  return {
    build,
    getSnapshot: (): OfflineSnapshot => snapshot,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },

    /** Once per page, when it is idle. */
    async start(): Promise<void> {
      if (!deps.enabled) {
        // The kill switch, for a browser whose worker has not been replaced yet.
        if (container && await container.getRegistration('/')) await removeAll();
        return;
      }
      if (!usable) return;
      listen(container, build.id);
      if (await container.getRegistration('/')) {
        await checkForUpdate();
        await cleanUp();
      } else if (deps.readPreference() === 'on' || (deps.installed() && deps.readPreference() !== 'off' && !deps.saveData())) {
        await register();
      }
    },

    checkForUpdate,

    /** The user asked for it. */
    async enable(): Promise<void> {
      if (!usable) return;
      deps.writePreference('on');
      await deps.persist().catch((err: unknown) => console.info('[offline] the browser may clear the kept files when it needs room', err));
      await register();
    },

    async disable(): Promise<void> {
      deps.writePreference('off');
      await removeAll();
      if (usable) set({ status: 'off', progress: null, updateReady: false });
    },

    /** The user asked for the new version. */
    async applyUpdate(): Promise<void> {
      const reg = await container?.getRegistration('/');
      const waiting = reg?.waiting;
      if (container && waiting) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, ANSWER_MS);
          container.addEventListener('controllerchange', () => { clearTimeout(timer); resolve(); }, { once: true });
          waiting.postMessage({ type: MSG_ACTIVATE });
        });
      }
      deps.reload();
    },
  };
}

export type OfflineClient = ReturnType<typeof createOfflineClient>;
