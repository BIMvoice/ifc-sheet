#!/usr/bin/env node
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
/**
 * Writes apps/viewer/src/whats-new/changes.json: the merged pull requests a
 * user would notice, grouped by ISO week, newest first. The app's "What's
 * New" tab and the /docs/whats-new/ page both read that one committed file,
 * so builds need no network. The rules (what is left out, which of New,
 * Fixed, Drawings and Engine/CLI a row goes under) are in lib/whats-new.mjs.
 *
 *   pnpm whats-new:generate [--since 2026-11-01] [--out <file>]
 *
 * Reads through `gh pr list`; in CI `GH_TOKEN` is the workflow's token.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildChanges, groupByWeek } from './lib/whats-new.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const since = arg('--since', '2026-11-01');
const out = path.resolve(arg('--out', path.join(root, 'apps/viewer/src/whats-new/changes.json')));

const raw = execFileSync('gh', ['pr', 'list', '--state', 'merged', '--base', 'main', '--limit', '1000', '--json', 'number,title,mergedAt,author,labels,files'], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
const prs = JSON.parse(raw).map((p) => ({
  number: p.number,
  title: p.title,
  mergedAt: p.mergedAt,
  author: p.author?.login ?? '',
  labels: (p.labels ?? []).map((l) => l.name),
  files: (p.files ?? []).map((f) => f.path),
}));
const changes = buildChanges(prs, since);
if (changes.length === 0) throw new Error(`No merged pull request since ${since} was found; not overwriting ${out}.`);
const data = { since, weeks: groupByWeek(changes) };
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, `${JSON.stringify(data, null, 2)}\n`);
console.log(`${changes.length} changes in ${data.weeks.length} weeks since ${since} written to ${path.relative(root, out)} (of ${prs.length} merged pull requests read).`);
