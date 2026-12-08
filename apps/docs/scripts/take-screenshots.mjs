#!/usr/bin/env node
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
/**
 * Takes the screenshots of the user guide from the running app (the demo project, a block of flats) and writes them
 * as webp into apps/docs/public/img. Not part of the build: run it by hand when the screen changes.
 *
 *   pnpm --filter @ifcsheet/docs screenshots [--url http://localhost:3000/] [--only name,name]
 *
 * Needs `pnpm dev` running in apps/viewer, Playwright with a Chromium (set PLAYWRIGHT_CHROMIUM to a browser
 * binary to use another one) and `cwebp` on the PATH (without it the images stay png).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(here, '../public/img');
const args = process.argv.slice(2);
const arg = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const url = arg('--url', 'http://localhost:3000/');
const only = arg('--only', '') ? arg('--only', '').split(',') : null;
fs.mkdirSync(outDir, { recursive: true });

let hasWebp = true;
try { execFileSync('cwebp', ['-version'], { stdio: 'ignore' }); } catch { hasWebp = false; }

const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM || undefined,
  args: ['--enable-unsafe-webgpu', '--use-angle=swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 });
page.on('pageerror', (e) => console.log('page error:', e.message));

/** Saves a clip of the screen as `name.webp` (or png). `clip` is x, y, width, height in CSS pixels. */
async function shot(name, clip) {
  if (only && !only.includes(name)) return;
  const png = path.join(outDir, `${name}.png`);
  await page.screenshot({ path: png, clip: clip ? { x: clip[0], y: clip[1], width: clip[2], height: clip[3] } : undefined });
  if (hasWebp) {
    execFileSync('cwebp', ['-q', '78', '-m', '6', '-quiet', png, '-o', path.join(outDir, `${name}.webp`)]);
    fs.rmSync(png);
  }
  console.log('wrote', name);
}
const step = async (label, fn) => {
  try { await fn(); } catch (e) { console.log(`STEP FAILED ${label}: ${String(e.message).split('\n')[0]}`); }
};
const btn = (name) => page.getByRole('button', { name, exact: true }).last();
const wait = (ms) => page.waitForTimeout(ms);
/** The Shortcuts tab lists each action and its keys, in groups. Writes them as the table the reference page includes. */
async function writeShortcutsTable() {
  const text = await page.locator('[role=dialog] [role=tabpanel]:visible').first().innerText();
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean).filter((l) => !l.startsWith('Learn more') && l !== 'Customise keys');
  const groups = ['Sheets', 'Drafting', 'UI', 'Help'];
  const out = ['<!-- Written by apps/docs/scripts/take-screenshots.mjs from the Shortcuts tab of the Keyboard dialog. Do not edit by hand. -->', ''];
  let i = 0;
  while (i < lines.length) {
    if (groups.includes(lines[i])) { out.push('', `### ${lines[i]}`, '', '| Action | Keys |', '| --- | --- |'); i += 1; continue; }
    out.push(`| ${lines[i].replaceAll('|', '/')} | ${lines[i + 1].split(', ').map((k) => `\`${k}\``).join(' or ')} |`);
    i += 2;
  }
  fs.writeFileSync(path.resolve(here, '../reference/shortcuts-table.md'), out.join('\n') + '\n');
  console.log('wrote reference/shortcuts-table.md');
}
const closeNotices = async () => {
  await page.locator('[aria-label="No thanks, hide the tour invite"]').click({ timeout: 500 }).catch(() => {});
  for (const toast of await page.locator('[data-toast-seq]').all()) await toast.locator('button').last().click({ timeout: 500 }).catch(() => {});
};

await page.goto(url, { waitUntil: 'load' });
await wait(3500);
await step('start', async () => { await closeNotices(); await shot('start', [0, 0, 1440, 780]); });

// The help menu and the dialogs that hang off it.
await step('help', async () => {
  await page.getByRole('button', { name: 'Help' }).last().click();
  await wait(600);
  await shot('help-menu', [1000, 0, 440, 560]);
  await page.getByRole('menuitem', { name: 'Use offline…' }).click();
  await wait(1000);
  await shot('offline');
  await page.keyboard.press('Escape');
});
await step('keyboard', async () => {
  await btn('Keyboard').click();
  await wait(1000);
  await shot('shortcuts');
  await writeShortcutsTable();
  await page.getByRole('tab', { name: "What's New" }).click();
  await wait(800);
  await shot('whats-new-tab');
  await page.keyboard.press('Escape');
});

// The demo project.
await page.getByRole('button', { name: 'Demo project' }).last().click();
await wait(20000);
await closeNotices();
await step('welcome', async () => shot('welcome', [0, 48, 1440, 800]));
await step('annotate', async () => {
  await btn('Annotate the set').click();
  await wait(1200);
  await shot('annotate-panel', [1056, 0, 384, 860]);
  await page.keyboard.press('Escape');
});
await step('missing', async () => {
  await btn('What is missing').click();
  await wait(1500);
  await shot('missing-panel', [1000, 0, 440, 860]);
  await page.keyboard.press('Escape');
});
await step('issue', async () => {
  await btn('Issue the set').click();
  await wait(1500);
  await shot('issue-panel', [1056, 0, 384, 860]);
  await page.keyboard.press('Escape');
});
await step('project', async () => {
  await btn('Project').click();
  await wait(1500);
  await shot('project-drawer', [0, 48, 330, 800]);
  await btn('My template').click();
  await wait(1000);
  await shot('my-template', [0, 48, 700, 800]);
  await page.mouse.click(291, 83);
  await wait(500);
});

await page.getByRole('button', { name: /Open the drawing set/ }).first().click();
await wait(3500);
await step('wall', async () => shot('wall', [0, 48, 1440, 800]));
await page.mouse.dblclick(200, 340);
await wait(6000);
await step('sheet', async () => shot('sheet', [0, 48, 1440, 760]));
await step('revisions', async () => {
  await btn('Revisions').click();
  await wait(1200);
  await shot('revisions-card', [1056, 90, 360, 700]);
  await btn('Revisions').click();
});
await step('title-block', async () => {
  await btn('Title block').click();
  await wait(1200);
  await shot('title-block', [0, 48, 1440, 800]);
  await btn('Title block').click();
});

// In a drawing.
await page.mouse.dblclick(420, 420);
await wait(5000);
await step('drawing', async () => shot('drawing', [0, 48, 1440, 800]));
await step('dimension', async () => {
  await btn('Dimension').click();
  await wait(1000);
  await shot('dimension-card', [0, 48, 1440, 800]);
  await page.mouse.click(404, 330);
  await page.mouse.click(404, 600);
  await wait(500);
  await page.mouse.click(330, 460);
  await wait(800);
  await btn('Done').first().click().catch(() => {});
  await wait(800);
  await shot('dimension-result', [0, 48, 1440, 800]);
});
await step('text', async () => {
  await btn('Text').click();
  await wait(800);
  await shot('text-card', [0, 48, 1440, 800]);
  await page.mouse.click(430, 730);
  await wait(500);
  await page.keyboard.type('Entrance hall');
  await wait(400);
  await shot('text-typing', [0, 48, 1440, 800]);
  await page.keyboard.press('Enter');
  await wait(400);
  await page.keyboard.press('Escape');
  await wait(800);
  await shot('text-result', [0, 48, 1440, 800]);
});
await step('hatch', async () => {
  await btn('Hatched zone').click();
  await wait(800);
  await shot('hatch-card', [0, 48, 1440, 800]);
  await page.getByLabel('All joined').check();
  await page.mouse.click(467, 421);
  await wait(1500);
  await shot('hatch-result', [0, 48, 1440, 800]);
  await btn('Done').first().click().catch(() => {});
});
await step('cloud', async () => {
  await btn('Revision cloud').click();
  await wait(800);
  await shot('cloud-card', [0, 48, 1440, 800]);
  await btn('Done').first().click().catch(() => {});
});
await step('detail', async () => {
  await btn('Add a drawing').click();
  await wait(1000);
  await shot('add-drawing', [0, 48, 1440, 800]);
  await page.getByRole('button', { name: /Detail of an area/ }).click();
  await wait(1500);
  await page.mouse.click(430, 250);
  await page.mouse.move(600, 330);
  await page.mouse.click(650, 380);
  await wait(3000);
  await shot('detail-mark', [0, 48, 1440, 800]);
  await btn('Project').click();
  await wait(1500);
  await shot('detail-sheets-list', [0, 48, 330, 800]);
  await page.locator('aside[aria-label="Project"]').getByText('A-501').first().click();
  await wait(1500);
  await page.mouse.click(291, 83);
  await wait(4000);
  await shot('detail-sheet', [0, 48, 1440, 800]);
});

await browser.close();
