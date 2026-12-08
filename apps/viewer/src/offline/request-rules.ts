/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What the offline worker does with a request (#993): the one place that decides it, pure, so it is tested without
 * a browser. Everything not named here goes to the network as if there were no worker, and NOTHING is stored while
 * the app runs: the caches are filled at install time from the build's own list. So a user's file, an API answer
 * or a sign-in can never land in them.
 */
import { ICON_FONT_FILE_PREFIX, type OfflineManifest } from './config';

export type OfflineRule =
  /** Not ours: the browser handles it. */
  | 'bypass'
  /** A page of the app: the network first, else the cached page of this worker's own build. */
  | 'page'
  /** A file of this build: from its cache. */
  | 'build-file'
  /** A content-hashed file this build does not list: an older build's, for a tab still running it. Any of our caches, else the network. */
  | 'other-build-file'
  /** The icon font: our cache, else the network. */
  | 'icon-font';

export interface RuleRequest {
  url: string;
  method: string;
  mode: string;
  hasRange: boolean;
}

export interface RuleContext {
  origin: string;
  files: ReadonlySet<string>;
  hashedPrefix: string;
  iconFontCss: OfflineManifest['iconFontCss'];
}

/** Paths that are never answered by the worker, whatever asks for them: API relays, the MCP endpoint and pages, sign-in, analytics, and the user guide at /docs/ (its own site, never the app's page). */
const NEVER = ['/api', '/mcp', '/oauth', '/docs', '/_vercel', '/.well-known', '/sw.js'];
const isNever = (path: string): boolean => NEVER.some((p) => path === p || path.startsWith(`${p}/`));

export function offlineRule(request: RuleRequest, ctx: RuleContext): OfflineRule {
  if (request.method !== 'GET' || request.hasRange || !URL.canParse(request.url)) return 'bypass';
  const url = new URL(request.url);
  if (url.origin !== ctx.origin) {
    const font = request.url === ctx.iconFontCss || request.url.startsWith(ICON_FONT_FILE_PREFIX);
    return font ? 'icon-font' : 'bypass';
  }
  if (isNever(url.pathname)) return 'bypass';
  // A path with a dot is a file, which the host does not answer with the app's page (vercel.json).
  if (request.mode === 'navigate') return url.pathname.includes('.') && url.pathname !== '/index.html' ? 'bypass' : 'page';
  if (url.search !== '') return 'bypass';
  if (ctx.files.has(url.pathname)) return 'build-file';
  if (url.pathname.startsWith(ctx.hashedPrefix)) return 'other-build-file';
  return 'bypass';
}

/** What an open tab answered when asked its build; null when it did not answer (frozen, or not our page). */
export type TabBuild = string | null;

/**
 * The caches no open tab needs. One tab that does not answer keeps them all: it may be running any build.
 */
export function cachesToDelete(
  names: readonly string[],
  own: string,
  inUse: readonly TabBuild[],
  isOurs: (name: string) => boolean,
  nameOf: (build: string) => string,
): string[] {
  const keep = new Set([own]);
  for (const build of inUse) {
    if (build === null) return [];
    keep.add(nameOf(build));
  }
  return names.filter((n) => isOurs(n) && !keep.has(n));
}
