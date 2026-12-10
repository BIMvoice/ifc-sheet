#!/usr/bin/env node
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Puts the built user guide (apps/docs, VitePress) into the viewer's build output as `docs/`, so the app's own site
 * serves it at /docs/. Runs after `vite build` (the viewer's `build` script), for two reasons:
 *
 *   - `vite build` empties `dist/` first, so a copy made before it would be wiped.
 *   - The offline worker plugin lists the files in `dist/` when the bundle closes and keeps those for offline use.
 *     The guide is not in that list on purpose: it is public pages, not part of the app.
 *
 * If the guide has not been built yet (a plain `pnpm --filter @ifc-lite/viewer build`), it is built here first.
 *
 *   node scripts/copy-user-docs.mjs [--from <docs dist>] [--to <viewer dist>/docs]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_FROM = path.join(repoRoot, 'apps/docs/.vitepress/dist');
const DEFAULT_TO = path.join(repoRoot, 'apps/viewer/dist/docs');

/** Copies the built guide to `to`, replacing what is there. Throws when the guide has no start page. */
export function copyUserDocs({ from = DEFAULT_FROM, to = DEFAULT_TO } = {}) {
  if (!fs.existsSync(path.join(from, 'index.html'))) {
    throw new Error(`The user guide is not built: ${path.join(from, 'index.html')} is missing. Run pnpm --filter @ifcsheet/docs build.`);
  }
  fs.rmSync(to, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.cpSync(from, to, { recursive: true });
  return to;
}

function arg(name, fallback) {
  const args = process.argv.slice(2);
  return args.includes(name) ? path.resolve(args[args.indexOf(name) + 1]) : fallback;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const from = arg('--from', DEFAULT_FROM);
  const to = arg('--to', DEFAULT_TO);
  if (!fs.existsSync(path.join(from, 'index.html'))) {
    console.log('The user guide is not built yet; building it.');
    execFileSync('pnpm', ['--filter', '@ifcsheet/docs', 'build'], { cwd: repoRoot, stdio: 'inherit' });
  }
  console.log('Copied the user guide to', copyUserDocs({ from, to }));
}
