/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** What the offline worker answers, and what it never touches (#993). */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cacheNameOf, isOfflineCache } from './config.js';
import { cachesToDelete, offlineRule, type RuleContext, type RuleRequest } from './request-rules.js';

const ORIGIN = 'https://sheet.example';
const FONT_CSS = 'https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined';
const ctx: RuleContext = { origin: ORIGIN, files: new Set(['/assets/main-abc.js', '/fonts/Inter-Regular.ttf', '/manifest.json']), hashedPrefix: '/assets/', iconFontCss: FONT_CSS };
const ask = (url: string, over: Partial<RuleRequest> = {}): string =>
  offlineRule({ url: url.startsWith('/') ? ORIGIN + url : url, method: 'GET', mode: 'cors', hasRange: false, ...over }, ctx);
const go = (url: string): string => ask(url, { mode: 'navigate' });

describe('offlineRule', () => {
  it('answers the app\'s pages, whatever their query', () => {
    assert.equal(go('/'), 'page');
    assert.equal(go('/index.html'), 'page');
    assert.equal(go('/?model=/samples/bloc-p4.ifc'), 'page');
  });

  it('answers the files this build lists, and an older build\'s hashed files', () => {
    assert.equal(ask('/assets/main-abc.js'), 'build-file');
    assert.equal(ask('/fonts/Inter-Regular.ttf'), 'build-file');
    assert.equal(ask('/assets/main-old.js'), 'other-build-file');
  });

  it('never touches API, MCP, sign-in, analytics and user guide (/docs/) requests, as a fetch or as a page', () => {
    for (const path of ['/api/chat', '/api/bsdd/x', '/api/dalux', '/mcp', '/mcp/playground', '/oauth/dropbox/callback', '/oauth/msgraph/callback.html', '/_vercel/insights/script.js', '/.well-known/x', '/sw.js', '/docs/', '/docs/guide/annotate-the-set', '/docs/whats-new/']) {
      assert.equal(ask(path), 'bypass', path);
      assert.equal(go(path), 'bypass', `${path} opened`);
    }
  });

  it('never touches an API path even when the build would list it', () => {
    const listed: RuleContext = { ...ctx, files: new Set(['/api/chat', '/oauth/bcf/callback.html']) };
    for (const path of listed.files) assert.equal(offlineRule({ url: ORIGIN + path, method: 'GET', mode: 'cors', hasRange: false }, listed), 'bypass');
  });

  it('never touches anything but GET, a partial read, or a file asked for with a query', () => {
    for (const method of ['POST', 'PUT', 'HEAD', 'DELETE']) assert.equal(ask('/assets/main-abc.js', { method }), 'bypass', method);
    assert.equal(ask('/assets/main-abc.js', { hasRange: true }), 'bypass');
    assert.equal(ask('/manifest.json?token=1'), 'bypass');
  });

  it('never touches other hosts, but for the icon font', () => {
    for (const url of ['https://eu.i.posthog.com/e/', 'https://api.anthropic.com/v1/messages', 'https://example.org/model.ifc', 'https://fonts.googleapis.com/css2?family=Other', 'https://fonts.gstatic.com/s/inter/v1/x.woff2']) assert.equal(ask(url), 'bypass', url);
    assert.equal(ask(FONT_CSS, { mode: 'no-cors' }), 'icon-font');
    assert.equal(ask('https://fonts.gstatic.com/s/materialsymbolsoutlined/v1/x.woff2'), 'icon-font');
  });

  it('never touches a model or any other file the build does not list', () => {
    assert.equal(ask('/samples/mine.ifc'), 'bypass');
    assert.equal(ask('/some/data.json'), 'bypass');
    assert.equal(go('/samples/mine.ifc'), 'bypass');
    assert.equal(ask('blob:https://sheet.example/6f1c'), 'bypass');
    assert.equal(ask('not a url'), 'bypass');
  });
});

describe('cachesToDelete', () => {
  const names = ['ifcsheet-offline-1', 'ifcsheet-offline-2', 'ifcsheet-offline-3', 'someone-else'];
  const del = (inUse: (string | null)[]): string[] => cachesToDelete(names, 'ifcsheet-offline-3', inUse, isOfflineCache, cacheNameOf);

  it('deletes the builds no tab runs, and only our own caches', () => {
    assert.deepEqual(del(['3']), ['ifcsheet-offline-1', 'ifcsheet-offline-2']);
    assert.deepEqual(del([]), ['ifcsheet-offline-1', 'ifcsheet-offline-2']);
  });

  it('keeps the build an open tab still runs', () => {
    assert.deepEqual(del(['3', '2']), ['ifcsheet-offline-1']);
  });

  it('keeps everything while one tab does not answer', () => {
    assert.deepEqual(del(['3', null]), []);
  });
});
