#!/usr/bin/env node
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Writes the user guide pages that come from other files, so there is one copy of each fact:
 *
 *   - whats-new/index.md          from apps/viewer/src/whats-new/changes.json (the log the app shows too)
 *   - reference/command-line/     from docs/guide/ifcsheet-cli.md
 *   - reference/mcp/              from docs/guide/ifcsheet-mcp.md
 *
 * The three outputs are not committed (see apps/docs/.gitignore). `pnpm --filter @ifcsheet/docs build` and `dev`
 * run this first.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const docsRoot = path.resolve(here, '..');
const repoRoot = path.resolve(docsRoot, '../..');

const GENERATED = (from) => `<!-- Written by apps/docs/scripts/prepare.mjs from ${from}. Do not edit by hand. -->`;

/** What a category is called on the page. The app tab says the same (`whatsNew.category.*`). */
const CATEGORY_NAMES = {
  New: 'New',
  Fixed: 'Fixed',
  Drawings: 'Drawings',
  'Engine/CLI': 'Engine and command line',
};
const CATEGORY_ORDER = ['New', 'Fixed', 'Drawings', 'Engine/CLI'];
const REPO_URL = 'https://github.com/BIMvoice/ifcsheet';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** `2026-12-07` as `7 December 2026`. */
export function longDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** A pull request title as text a Markdown page shows as written: no HTML, no Vue interpolation. */
export function safeTitle(title) {
  return title
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\{\{/g, '{ {')
    .replace(/\}\}/g, '} }')
    .replace(/([*_`[\]|])/g, '\\$1');
}

/** The Markdown of the What's new page for the data file. */
export function whatsNewMarkdown(data) {
  const out = [
    '---',
    "title: What's new",
    'description: The changes to IfcSheet, week by week, newest first.',
    "keywords: what's new, changes, changelog, release notes, updates, fixes, new features, history",
    '---',
    '',
    GENERATED('apps/viewer/src/whats-new/changes.json'),
    '',
    "# What's new",
    '',
    `The changes you can notice in IfcSheet, week by week, newest first. The list starts on ${longDate(data.since)}. The same list is in the app: select **Keyboard**, then the tab **What's New**.`,
    '',
    'A change has one of four labels: **New** is a new thing you can do. **Fixed** is a mistake that is now gone. **Drawings** is a change in how the drawings look. **Engine and command line** is a change in the `ifcsheet` command or in MCP.',
    '',
  ];
  for (const week of data.weeks) {
    out.push(`## Week of ${longDate(week.monday)}`, '');
    for (const category of CATEGORY_ORDER) {
      const items = week.items.filter((item) => item.category === category);
      if (items.length === 0) continue;
      out.push(`### ${CATEGORY_NAMES[category]}`, '');
      for (const item of items) {
        out.push(`- ${safeTitle(item.title)} ([#${item.number}](${REPO_URL}/pull/${item.number}))`);
      }
      out.push('');
    }
  }
  return out.join('\n');
}

/** An engine guide as a page of the guide: front matter on top, the two cross-links pointed at the pages here. */
export function engineGuidePage(source, { title, description, keywords, from }) {
  const body = source
    .replace(/\]\(ifcsheet-mcp\.md\)/g, '](/reference/mcp/)')
    .replace(/\]\(ifcsheet-cli\.md\)/g, '](/reference/command-line/)');
  return ['---', `title: ${title}`, `description: ${description}`, `keywords: ${keywords}`, '---', '', GENERATED(from), '', body].join('\n');
}

function write(relative, text) {
  const file = path.join(docsRoot, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text.endsWith('\n') ? text : `${text}\n`);
  console.log('wrote', relative);
}

export function prepare() {
  const data = JSON.parse(fs.readFileSync(path.join(repoRoot, 'apps/viewer/src/whats-new/changes.json'), 'utf8'));
  write('whats-new/index.md', whatsNewMarkdown(data));
  write(
    'reference/command-line/index.md',
    engineGuidePage(fs.readFileSync(path.join(repoRoot, 'docs/guide/ifcsheet-cli.md'), 'utf8'), {
      title: 'Command line',
      description: 'Make a drawing set from an IFC file with the ifcsheet command, without opening the app.',
      keywords: 'command line, cli, terminal, ifcsheet build, ifcsheet check, check-drawings, batch, server, script, npm, install, exit code',
      from: 'docs/guide/ifcsheet-cli.md',
    }),
  );
  write(
    'reference/mcp/index.md',
    engineGuidePage(fs.readFileSync(path.join(repoRoot, 'docs/guide/ifcsheet-mcp.md'), 'utf8'), {
      title: 'MCP',
      description: 'Let an AI assistant make and check a drawing set with the IfcSheet MCP tools.',
      keywords: 'mcp, ai, assistant, claude, cursor, agent, model context protocol, tools, ifcsheet_annotate, ifcsheet_check_drawings, endpoint',
      from: 'docs/guide/ifcsheet-mcp.md',
    }),
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) prepare();
