/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** Wires offline use (#993, `client.ts`) to the browser, once the page has loaded and is idle. */
import { toast } from '@/components/ui/toast';
import { resolve } from '@/i18n/registry';
import { RELOAD_HELD_EVENT } from '@/lib/offline-reload-hold';
import { reloadKeepingOpenModels } from '@/lib/reload-resume';
import { reportStaleDeployment } from '@/lib/stale-deployment';
import { createOfflineClient, readBuildInfo, type OfflineClient, type OfflinePreference } from './client';
import { BUILD_META, OFFLINE_ENABLED } from './config';

const PREFERENCE_KEY = 'ifcsheet:offline';
/** How often a tab that stays open looks for a new version. */
const CHECK_EVERY_MS = 60 * 60_000;

function readPreference(): OfflinePreference {
  try {
    const value = localStorage.getItem(PREFERENCE_KEY);
    return value === 'on' || value === 'off' ? value : null;
  } catch (err) {
    console.info('[offline] the choice cannot be read in this browser', err);
    return null;
  }
}

function writePreference(preference: 'on' | 'off'): void {
  try {
    localStorage.setItem(PREFERENCE_KEY, preference);
  } catch (err) {
    console.info('[offline] the choice cannot be kept in this browser', err);
  }
}

const isInstalled = (): boolean => ['standalone', 'window-controls-overlay', 'minimal-ui'].some((mode) => matchMedia(`(display-mode: ${mode})`).matches);
const saveData = (): boolean => (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;

export const offline: OfflineClient = createOfflineClient({
  enabled: OFFLINE_ENABLED,
  build: typeof document === 'undefined' ? null : readBuildInfo(document.querySelector<HTMLMetaElement>(`meta[name="${BUILD_META}"]`)),
  container: typeof navigator === 'undefined' ? null : navigator.serviceWorker ?? null,
  caches: typeof caches === 'undefined' ? null : caches,
  installed: isInstalled,
  saveData,
  online: () => navigator.onLine,
  readPreference,
  writePreference,
  persist: async () => navigator.storage?.persist?.(),
  later: (ms) => new Promise((done) => { setTimeout(done, ms); }),
  // What a click asks for; the models open now are opened again (reload-resume.ts).
  reload: () => reloadKeepingOpenModels('user'),
  // Quiet: it leaves by itself, and the Help menu's dialog keeps the offer.
  onUpdate: () => toast.info(resolve('offline.update'), { label: resolve('offline.reload'), onClick: () => void offline.applyUpdate() }),
});

function begin(): void {
  void offline.start().catch((err: unknown) => console.warn('[offline] could not start', err));
  let last = Date.now();
  const check = (): void => {
    if (document.visibilityState !== 'visible' || Date.now() - last < CHECK_EVERY_MS) return;
    last = Date.now();
    void offline.checkForUpdate().catch((err: unknown) => console.info('[offline] could not look for a new version', err));
  };
  setInterval(check, CHECK_EVERY_MS);
  document.addEventListener('visibilitychange', check);
}

let scheduled = false;

/** Called by the bootstrap. Nothing is registered or downloaded before the page has loaded and is idle. */
export function scheduleOffline(): void {
  if (scheduled || typeof window === 'undefined') return;
  scheduled = true;
  window.addEventListener(RELOAD_HELD_EVENT, () => {
    if (navigator.onLine) reportStaleDeployment();
    else toast.error(resolve('offline.partNeedsInternet'), 'offline-part');
  });
  const idle = (): void => {
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(begin, { timeout: 5000 });
    else window.setTimeout(begin, 2000);
  };
  if (document.readyState === 'complete') idle();
  else window.addEventListener('load', idle, { once: true });
}
