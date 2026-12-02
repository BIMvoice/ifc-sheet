/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** What the page, the worker and the build agree on (#993). Plain constants: the worker is bundled on its own. */

/**
 * THE KILL SWITCH. `false` and one deploy removes offline use from every browser that has it: the build then ships
 * a `sw.js` that deletes its caches and unregisters itself, and the page does the same for a browser that has not
 * fetched that file yet. Never remove `sw.js` from the deploy instead: a 404 leaves the worker installed.
 * See docs/guide/offline.md.
 */
export const OFFLINE_ENABLED: boolean = true;

export const WORKER_URL = '/sw.js';
const CACHE_PREFIX = 'ifcsheet-offline-';
/** One cache per build, so a page never reads a file of another build by accident. */
export const cacheNameOf = (build: string): string => `${CACHE_PREFIX}${build}`;
export const isOfflineCache = (name: string): boolean => name.startsWith(CACHE_PREFIX);

/** The `<meta>` the build writes into index.html: its id, what its files take up, and what they weigh compressed. */
export const BUILD_META = 'ifcsheet-build';

/** The icon font of the model tree, the one thing the page takes from another host. */
export const ICON_FONT_CSS_HOST = 'https://fonts.googleapis.com';
export const ICON_FONT_FILE_PREFIX = 'https://fonts.gstatic.com/s/materialsymbolsoutlined/';

/** What the build hands the worker. `files` are same-origin paths; the page itself (`/`) is not in it. */
export interface OfflineManifest {
  build: string;
  files: readonly string[];
  /** Same-origin prefix of content-hashed files: the same URL is always the same bytes. */
  hashedPrefix: string;
  /** The icon font's stylesheet, if index.html links one. */
  iconFontCss: string | null;
}

export const MSG_ACTIVATE = 'ifcsheet-offline:activate';
export const MSG_CLEAN = 'ifcsheet-offline:clean';
export const MSG_WHICH_BUILD = 'ifcsheet-offline:which-build';
export const MSG_PROGRESS = 'ifcsheet-offline:progress';
