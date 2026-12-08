/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The user guide builds, its pages are where the app's site expects them, its search finds what people type, and the
 * viewer's copy step puts it in place. Builds the guide once (about 20 seconds), so it is one file and not many.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import MiniSearch from 'minisearch';
import { copyUserDocs } from '../../../scripts/copy-user-docs.mjs';

const docsRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(docsRoot, '.vitepress/dist');

/** The pages the brief names, as `section/page`. */
const PAGES = [
  'start',
  'getting-started/what-is-ifcsheet',
  'getting-started/open-a-model',
  'getting-started/first-drawing-set',
  'getting-started/offline',
  'guide/sheets-and-views',
  'guide/annotate-the-set',
  'guide/dimensions-and-text',
  'guide/hatches',
  'guide/revision-clouds',
  'guide/details-and-callouts',
  'guide/reload-the-model',
  'guide/my-template',
  'guide/export',
  'reference/drawing-check',
  'reference/keyboard-shortcuts',
  'reference/command-line',
  'reference/mcp',
  'reference/glossary',
  'whats-new',
];

/** Opens the search index the way the page does: the same fields and the same search options as `config.mts`. */
function openSearchIndex() {
  const chunks = path.join(dist, 'assets/chunks');
  const file = fs.readdirSync(chunks).find((name) => name.startsWith('@localSearchIndexroot'));
  assert.ok(file, 'the build has a local search index');
  const source = fs.readFileSync(path.join(chunks, file), 'utf8');
  // The chunk is `var e=<template literal holding the JSON>;export{e as t};`: evaluate the literal.
  const literal = source.match(/^var e=(`[\s\S]*`);export/)?.[1];
  assert.ok(literal, 'the index chunk holds one template literal');
  const json = new Function(`return ${literal}`)();
  return MiniSearch.loadJSON(json, { fields: ['title', 'titles', 'text'], storeFields: ['title', 'titles'] });
}

/** The pages (without the #heading) the search offers for a phrase, best first. */
function pagesFor(index, phrase) {
  const found = index.search(phrase, { fuzzy: 0.2, prefix: true, boost: { title: 4, text: 2, titles: 1 } });
  return [...new Set(found.map((hit) => String(hit.id).replace(/#.*$/, '')))];
}

describe('the user guide', () => {
  before(() => {
    execFileSync('pnpm', ['run', 'build'], { cwd: docsRoot, stdio: 'pipe' });
  });

  it('has every page, as a folder URL under /docs/', () => {
    for (const page of PAGES) {
      assert.ok(fs.existsSync(path.join(dist, page, 'index.html')), `${page}/index.html is built`);
    }
    assert.ok(fs.existsSync(path.join(dist, 'index.html')), 'the home page is built');
  });

  it('puts every page under the /docs/ base', () => {
    const html = fs.readFileSync(path.join(dist, 'start/index.html'), 'utf8');
    assert.match(html, /src="\/docs\/assets\//);
    assert.doesNotMatch(html, /src="\/assets\//);
  });

  it('finds "revision cloud" (the page that explains it comes first)', () => {
    const pages = pagesFor(openSearchIndex(), 'revision cloud');
    assert.equal(pages[0], '/docs/guide/revision-clouds/', `got ${pages.slice(0, 3).join(', ')}`);
  });

  it('finds a page by the words people use for the same thing', () => {
    const index = openSearchIndex();
    const expected = {
      measure: '/docs/guide/dimensions-and-text/',
      dimension: '/docs/guide/dimensions-and-text/',
      'title block': '/docs/guide/sheets-and-views/',
      cartus: '/docs/guide/sheets-and-views/',
      print: '/docs/guide/export/',
      pdf: '/docs/guide/export/',
    };
    for (const [phrase, page] of Object.entries(expected)) {
      assert.ok(pagesFor(index, phrase).slice(0, 4).includes(page), `"${phrase}" finds ${page}; got ${pagesFor(index, phrase).slice(0, 4).join(', ')}`);
    }
  });

  it('every task page has the same parts', () => {
    const taskPages = PAGES.filter((page) => page.startsWith('guide/'));
    for (const page of taskPages) {
      const source = fs.readFileSync(path.join(docsRoot, page, 'index.md'), 'utf8');
      assert.match(source, /^## If something is wrong$/m, `${page} has "If something is wrong"`);
      assert.match(source, /^## What you see$/m, `${page} has "What you see"`);
      assert.match(source, /!\[[^\]]+\]\(\/img\/[^)]+\.webp\)/, `${page} has a screenshot`);
    }
  });

  it('is copied into the viewer build as docs/', () => {
    const target = fs.mkdtempSync(path.join(os.tmpdir(), 'viewer-dist-'));
    try {
      const to = copyUserDocs({ from: dist, to: path.join(target, 'docs') });
      assert.ok(fs.existsSync(path.join(to, 'index.html')));
      assert.ok(fs.existsSync(path.join(to, 'whats-new/index.html')));
    } finally {
      fs.rmSync(target, { recursive: true, force: true });
    }
  });

  it('refuses to copy a guide that is not built', () => {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'no-docs-'));
    try {
      assert.throws(() => copyUserDocs({ from: empty, to: path.join(empty, 'out') }), /not built/);
    } finally {
      fs.rmSync(empty, { recursive: true, force: true });
    }
  });
});
