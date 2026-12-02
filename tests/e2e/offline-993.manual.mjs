/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Offline use (#993) end to end, on two production builds served with the headers of vercel.json: keep build A,
 * take the server away, open FZK, show a sheet, issue PDF and DXF, save the project and open it again; then deploy
 * build B under the open tab and check that the tab keeps working, gets the notice, and after its reload runs B with
 * A's cache gone; then the kill-switch worker.
 *
 *   cd apps/viewer && pnpm build && mv dist /tmp/dist-a && pnpm build && cp -R dist /tmp/dist-b && cd ../..
 *   node tests/e2e/offline-993.manual.mjs /tmp/dist-a /tmp/dist-b
 *
 * @unwired-by-design it needs two full production builds and a browser that stops and restarts its own server; the
 * request rules and the update logic it exercises are unit-tested in apps/viewer/src/offline.
 */

import { chromium } from '@playwright/test';
import { existsSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';

const [distA, distB] = process.argv.slice(2).map((p) => resolve(p));
if (!distA || !distB) throw new Error('usage: offline-993.manual.mjs <dist A> <dist B>');
const ROOT = resolve(import.meta.dirname, '../..');
const FZK = join(ROOT, 'apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc');
const PORT = Number(process.env.OFFLINE_PORT ?? 4993);
const BASE = `http://localhost:${PORT}`;
const SHOTS = process.env.OFFLINE_SHOTS ?? mkdtempSync(join(tmpdir(), 'ifcsheet-offline-'));

// The host: vercel.json's header rules, 404 for an unknown file, the app's page for any other path.
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.webp': 'image/webp', '.ttf': 'font/ttf', '.ico': 'image/x-icon' };
const headerRules = JSON.parse(readFileSync(join(ROOT, 'vercel.json'), 'utf8')).headers.map((r) => ({ match: new RegExp(`^${r.source}$`), headers: r.headers }));
let dist = distA;
let override = null; // path -> body
const requested = [];
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, BASE).pathname);
  requested.push(path);
  for (const rule of headerRules) if (rule.match.test(path)) for (const h of rule.headers) res.setHeader(h.key, h.value);
  const file = join(dist, path === '/' || !path.includes('.') ? 'index.html' : path);
  if (override?.[path]) { res.setHeader('Content-Type', 'text/javascript'); res.end(override[path]); return; }
  if (!existsSync(file) || !statSync(file).isFile()) { res.statusCode = 404; res.setHeader('Content-Type', 'text/plain'); res.end('NOT_FOUND'); return; }
  if (!res.hasHeader('Content-Type')) res.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream');
  if (!res.hasHeader('Cache-Control')) res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
  res.end(readFileSync(file));
});
const up = () => new Promise((ok) => { server.listen(PORT, ok); });
const down = () => new Promise((ok) => { server.close(ok); server.closeAllConnections(); });

let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed += 1; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail === '' ? '' : `  (${detail})`}`); };
const buildOf = (dir) => /name="ifcsheet-build" content="([^"]+)"/.exec(readFileSync(join(dir, 'index.html'), 'utf8'))[1];
const A = buildOf(distA);
const B = buildOf(distB);
console.log(`build A ${A}, build B ${B}`);

await up();
const browser = await chromium.launch({ headless: true, executablePath: process.env.OFFLINE_CHROME, args: ['--enable-unsafe-webgpu', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true, locale: 'en-US' });
context.setDefaultTimeout(60_000);
await context.addInitScript(() => { try { localStorage.setItem('ifc-lite-theme', 'dark'); } catch (err) { console.warn(err); } });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('dialog', (d) => void d.accept());
const runs = () => page.evaluate(() => document.querySelector('meta[name="ifcsheet-build"]').content);
const cacheNames = () => page.evaluate(async () => (await caches.keys()).filter((n) => n.startsWith('ifcsheet-offline-')).sort());
// Asked again and again from here: the page's answer is a promise.
const until = async (test, ms) => { for (const end = Date.now() + ms; Date.now() < end && !await test(); ) await page.waitForTimeout(250); };
const isolated = () => page.evaluate(() => crossOriginIsolated && typeof SharedArrayBuffer === 'function' && new SharedArrayBuffer(8).byteLength === 8);
const controlled = () => page.evaluate(() => navigator.serviceWorker.controller !== null);
const shot = (name) => page.screenshot({ path: join(SHOTS, `${name}.png`) });
const closeTours = async () => { for (let i = 0; i < 12; i++) if (!await page.getByRole('button', { name: /^(Skip step|Skip \(use demo\)|End tour|Skip tour|Close tour)$/ }).first().click({ timeout: 700 }).then(() => true, () => false)) break; };
const openOfflineDialog = async () => { await page.getByRole('button', { name: 'Help', exact: true }).last().click(); await page.getByRole('menuitem', { name: 'Use offline…' }).click(); };
const online = async () => { await up(); await context.setOffline(false); };
const offline = async () => { await context.setOffline(true); await down(); };

console.log('\n1. Online, a plain visit');
await page.goto(BASE);
await page.getByTestId('wall-start').waitFor();
await page.waitForTimeout(8000);
check('a plain visit registers nothing and keeps nothing', !(await controlled()) && (await cacheNames()).length === 0 && !requested.includes('/sw.js'));
const isolatedOnline = await isolated();
check('cross-origin isolated online', isolatedOnline);
await page.evaluate(() => localStorage.setItem('ifcsheet-tour-done', '1'));
await closeTours();
await shot('1-start');

console.log('\n2. Use offline');
await openOfflineDialog();
console.log(`     ${await page.locator('[data-offline-cost]').textContent()}`);
await shot('2-dialog-off');
const before = Date.now();
await page.getByRole('button', { name: 'Use offline', exact: true }).click();
await page.locator('[data-offline-state="ready"]').waitFor({ timeout: 120_000 });
console.log(`     ready after ${((Date.now() - before) / 1000).toFixed(1)} s`);
check('the tab is controlled by the worker', await controlled());
check('one cache, of build A', JSON.stringify(await cacheNames()) === JSON.stringify([`ifcsheet-offline-${A}`]));
const usage = await page.evaluate(async () => {
  const cache = await caches.open((await caches.keys()).find((n) => n.startsWith('ifcsheet-offline-')));
  let bytes = 0;
  const keys = await cache.keys();
  const outside = keys.map((r) => r.url).filter((u) => !u.startsWith(location.origin));
  for (const k of keys) bytes += (await (await cache.match(k)).blob()).size;
  return { files: keys.length, mb: (bytes / 1e6).toFixed(1), outside };
});
console.log(`     ${usage.files} entries, ${usage.mb} MB; from another host: ${usage.outside.map((u) => u.slice(0, 70)).join(', ') || 'none'}`);
await shot('2-dialog-ready');

console.log('\n3. No server, no network: reload, FZK, a sheet, PDF, DXF, project');
await offline();
await page.reload();
await page.getByTestId('wall-start').waitFor();
check('the page opens offline, build A', (await runs()) === A);
check('cross-origin isolated as online', (await isolated()) === isolatedOnline);
await closeTours();
await page.locator('[data-testid="wall-start"] input[type=file][accept*=".ifc"]').setInputFiles(FZK);
const hang = page.locator('[data-tour="wall-hang"]');
await hang.waitFor({ timeout: 180_000 });
await hang.evaluate((e) => e.click());
await closeTours();
const caption = page.getByText(/^A-101 /).first();
await caption.waitFor({ timeout: 120_000 });
await page.waitForTimeout(4000);
await shot('3-wall-offline');
const opened = page.getByRole('button', { name: 'Hatched zone' });
for (let i = 0; i < 4 && await opened.count() === 0; i++) {
  await page.locator('[data-sheet-id]').first().dispatchEvent('dblclick', { bubbles: true });
  await opened.waitFor({ timeout: 8000 }).catch(() => {});
}
await opened.waitFor();
await page.waitForTimeout(5000);
const drawn = await page.locator('[data-sheet-id] path, [data-sheet-id] line, [data-sheet-id] polygon').count();
check('a sheet is open, with its drawings', drawn > 20, `${drawn} lines and shapes`);
await shot('3-sheet-offline');

await page.getByRole('button', { name: 'Issue the set', exact: true }).first().click();
// An issue downloads its drawing list as a CSV too: the file asked for is the one of that kind.
async function exported(extension, test, button) {
  const wanted = page.waitForEvent('download', { timeout: 120_000, predicate: (d) => d.suggestedFilename().endsWith(extension) });
  await page.getByRole('button', { name: button }).first().click();
  const download = await wanted;
  const bytes = readFileSync(await download.path());
  await page.waitForTimeout(1500);
  return { name: download.suggestedFilename(), bytes, label: `${download.suggestedFilename()}, ${bytes.length} bytes`, ok: test(bytes) };
}
const pdf = await exported('.pdf', (b) => b.subarray(0, 5).toString() === '%PDF-' && b.length > 20_000, 'Issue as PDF');
check('PDF issued offline', pdf.ok, pdf.label);
await page.waitForTimeout(1500);
await shot('3-issue-offline');
const dxf = await exported('.zip', (b) => b.subarray(0, 2).toString() === 'PK' && b.length > 5000, 'DXF, zipped');
check('DXF issued offline', dxf.ok, dxf.label);
const project = await exported('.json', (b) => b.length > 500, /^Save the project/);
check('project saved offline', project.ok, project.label);
const saved = JSON.parse(project.bytes.toString('utf8'));
await page.reload();
await page.getByTestId('wall-start').waitFor();
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('ifcsheet:offline', 'on'); });
await page.locator('[data-testid="wall-start"] input[type=file][accept*=".ifc"]').setInputFiles(FZK);
await page.getByTestId('wall-start').waitFor({ state: 'detached', timeout: 180_000 });
await page.waitForTimeout(6000);
await closeTours();
await shot('3-reopened-offline');
await page.getByRole('button', { name: 'Project', exact: true }).click();
await page.locator('input[type=file][accept^=".ifclite-project.json"]').first().setInputFiles({ name: project.name, mimeType: 'application/json', buffer: project.bytes });
await page.getByText(/^A-101 /).first().waitFor({ timeout: 60_000 });
check('the saved project opens offline', saved.sheets?.length > 0, `${saved.sheets?.length} sheets`);
await page.keyboard.press('Escape');
if (await hang.count()) await hang.evaluate((e) => e.click());
await closeTours();
await page.getByRole('button', { name: 'Schedules', exact: true }).first().click();
await page.waitForTimeout(2500);
await shot('3-schedules-offline');
await page.getByRole('button', { name: 'Issue the set', exact: true }).first().click();
check('no page error offline', errors.length === 0, errors.slice(0, 3).join(' | '));

console.log('\n4. Build B is deployed under the open tab');
dist = distB;
requested.length = 0;
await online();
await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update(); });
const notice = page.getByText('A new version of IfcSheet is ready.').first();
await notice.waitFor({ timeout: 120_000 });
check('the notice is shown', true);
await shot('4-notice');
check('no reload: the tab still runs A, its set on screen', (await runs()) === A && await caption.count() > 0);
check('both caches are kept', JSON.stringify(await cacheNames()) === JSON.stringify([`ifcsheet-offline-${A}`, `ifcsheet-offline-${B}`].sort()));
const reused = JSON.parse(/self\.__OFFLINE__=(.*);\n/.exec(readFileSync(join(distB, 'sw.js'), 'utf8'))[1]).files.length - new Set(requested.filter((p) => p.startsWith('/assets/') || p.includes('.'))).size;
console.log(`     files of B copied from A's cache instead of downloaded: about ${reused}`);
// A file of A that the server no longer has, asked for by the old tab.
const onlyA = JSON.parse(/self\.__OFFLINE__=(.*);\n/.exec(readFileSync(join(distA, 'sw.js'), 'utf8'))[1]).files.find((f) => f.startsWith('/assets/') && !existsSync(join(distB, f)));
check('the old tab still gets a file only A had', await page.evaluate(async (f) => (await fetch(f)).ok, onlyA), onlyA);
const again = await exported('.pdf', (b) => b.subarray(0, 5).toString() === '%PDF-', 'Issue as PDF').catch((e) => ({ ok: false, label: String(e).slice(0, 120) }));
check('the old tab still works: PDF issued again', again.ok, again.label);

console.log('\n5. A second tab runs B while the first keeps A');
const second = await context.newPage();
await second.goto(BASE);
await second.getByTestId('wall-start').waitFor();
await second.waitForTimeout(8000);
check('the second tab runs B', (await second.evaluate(() => document.querySelector('meta[name="ifcsheet-build"]').content)) === B);
check('the first tab was not reloaded', (await runs()) === A && await caption.count() > 0);
check('A stays cached while the first tab runs it', (await cacheNames()).includes(`ifcsheet-offline-${A}`));
check('the first tab still gets a file only A had, from the new worker', await page.evaluate(async (f) => (await fetch(f)).ok, onlyA));
await second.close();

console.log('\n6. Reload from the Help dialog');
await page.keyboard.press('Escape');
await openOfflineDialog();
await shot('6-dialog-update');
await Promise.all([page.waitForEvent('load'), page.locator('[role="dialog"]').getByRole('button', { name: 'Reload' }).click()]);
await page.waitForFunction((b) => document.querySelector('meta[name="ifcsheet-build"]')?.content === b, B);
check('after the reload the tab runs B', (await runs()) === B);
await until(async () => (await cacheNames()).length === 1, 60_000);
check('the old cache is gone', JSON.stringify(await cacheNames()) === JSON.stringify([`ifcsheet-offline-${B}`]), (await cacheNames()).join(', '));
await offline();
await page.reload();
check('offline again, build B', (await runs()) === B);
check('cross-origin isolated', await isolated());
await online();

console.log('\n7. The kill switch: one deploy whose sw.js carries no manifest');
// Once the boot is over. A worker that is still answering requests is replaced when it is done, and under Playwright
// (devtools attached to it) the browser never finds it idle.
await page.waitForTimeout(10_000);
override = { '/sw.js': readFileSync(join(distB, 'sw.js'), 'utf8').replace(/^self\.__OFFLINE__=.*;\n/, 'self.__OFFLINE__=null;\n') };
await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration())?.update(); });
const registered = () => page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length);
await until(async () => await registered() === 0 && (await cacheNames()).length === 0, 30_000);
check('nobody is registered any more', await registered() === 0);
check('nothing is kept any more', (await cacheNames()).length === 0);
check('the tab was not reloaded and runs B', (await runs()) === B);

console.log(`\nscreenshots: ${SHOTS}`);
console.log(failed === 0 ? 'ALL OK' : `${failed} FAILED`);
await browser.close();
await down();
process.exit(failed === 0 ? 0 : 1);
