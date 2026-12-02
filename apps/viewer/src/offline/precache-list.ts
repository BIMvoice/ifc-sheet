/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Which files of a build are kept for offline use (#993). Run by the build (`vite-plugins/offline-worker.ts`).
 * Everything the app can reach is kept, because a chunk missing offline is a broken panel; left out is what is of no
 * use without internet (the map, the globe's data, the chat client, live collaboration, the MCP pages), what
 * only a test opens, and the in-browser TypeScript compiler of the script panel (14 MB, one panel).
 */

/** By file name: whole chunks, and the files only they load. */
const ONLINE_ONLY = [
  /^esbuild-/,
  /^automerge_wasm/,
  /^maplibre-gl/,
  /^anthropic-client-/,
  /^Mcp(Landing|Playground)-/,
  /^use-mcp-page-/,
  /^three-/,
  /^RteGpuWitness-/,
  /^lazProbe-/,
];

/** By path from the site's root, no leading slash. */
const NOT_KEPT = [
  /^cesium\//,
  /^oauth\//,
  /\.map$/,
  /\.txt$/,
  /^sw\.js$/,
  /^index\.html$/, // the page is stored on its own, checked against the build id
  /^laz-probe\.html$/,
  /^samples\/(infra-bridge|hello-wall)\.ifc$/, // only the MCP pages open them
];

const baseName = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

/**
 * `staticImports` is the build's graph of chunks a chunk cannot run without. An online-only chunk that a kept chunk
 * imports statically is kept too, else the kept one would not load.
 */
export function precacheList(files: readonly string[], staticImports: ReadonlyMap<string, readonly string[]>): string[] {
  const candidates = files.filter((f) => !NOT_KEPT.some((r) => r.test(f)));
  const all = new Set(candidates);
  const kept = new Set(candidates.filter((f) => !ONLINE_ONLY.some((r) => r.test(baseName(f)))));
  const queue = [...kept];
  for (let file = queue.pop(); file !== undefined; file = queue.pop()) {
    for (const dep of staticImports.get(file) ?? []) {
      if (!all.has(dep) || kept.has(dep)) continue;
      kept.add(dep);
      queue.push(dep);
    }
  }
  return [...kept].sort();
}
