/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// e2e-lane: viewer-e2e

/**
 * The issued PDF's text lies as the screen shows it. The PDF writer centres a text, and spreads one with a `textLength`, by the
 * width the browser measures, and only a real browser measures: the page must do it in the font the PDF embeds.
 */

import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';
import { openDemoSheet } from './wall-demo.helpers';

interface Item { str: string; width: number; transform: number[] }
interface Reader {
  getDocument(input: { data: Uint8Array }): { promise: Promise<{ numPages: number; getPage(n: number): Promise<{ getTextContent(): Promise<{ items: object[] }> }> }>; destroy(): Promise<void> };
}

const MM = 25.4 / 72;
const STATUS = 'Nu se folosește la execuție';

/** Every text of the PDF: its page, width and size in mm, and the x of its middle for a level one. */
async function textsOf(path: string) {
  const viewer = createRequire(join(process.cwd(), 'apps/viewer/package.json'));
  const reader = (await import(pathToFileURL(viewer.resolve('pdfjs-dist/legacy/build/pdf.mjs')).href)) as Reader;
  const task = reader.getDocument({ data: new Uint8Array(await readFile(path)) });
  const pdf = await task.promise;
  const out: { page: number; text: string; width: number; size: number; middle: number }[] = [];
  for (let page = 1; page <= pdf.numPages; page++) {
    for (const item of (await (await pdf.getPage(page)).getTextContent()).items as Item[]) {
      if (!item.str?.trim()) continue;
      out.push({ page, text: item.str, width: item.width * MM, size: Math.hypot(item.transform[0], item.transform[1]) * MM, middle: (item.transform[4] + item.width / 2) * MM });
    }
  }
  await task.destroy();
  return out;
}

test('the issued PDF centres a text in its box and keeps a sheet reference to its length on screen', async ({ page }, testInfo) => {
  test.setTimeout(240000);
  const fonts: string[] = [];
  page.on('request', (r) => { if (/\/Inter-[^/]*\.ttf/.test(r.url())) fonts.push(r.url()); });
  await openDemoSheet(page);
  await page.getByRole('button', { name: 'Issue the set' }).click();
  await page.getByLabel('Status on every sheet').selectOption('own');
  await page.getByLabel('Status text').fill(STATUS);
  await page.getByLabel('Status text').press('Enter');
  const mark = page.locator('svg[data-sheet-id]').filter({ has: page.locator('[data-title-block]') }).first().locator('[data-sheet-status]');
  await expect(mark).toHaveText(STATUS);
  const boxMiddle = await mark.locator('rect').evaluate((r) => Number(r.getAttribute('x')) + Number(r.getAttribute('width')) / 2);
  expect(fonts, 'the font files are loaded for an issue, not before').toEqual([]);

  const panel = page.getByRole('complementary', { name: 'Issue the set' });
  const saved = page.waitForEvent('download', { predicate: (d) => d.suggestedFilename().endsWith('.pdf'), timeout: 200000 });
  await panel.getByRole('button', { name: 'Issue as PDF' }).click();
  const path = testInfo.outputPath('set.pdf');
  await (await saved).saveAs(path);
  expect(fonts).toHaveLength(2);
  expect(await page.evaluate(() => [...document.fonts].filter((f) => f.family.includes('Inter')).length), 'the page gives the font back').toBe(0);
  const texts = await textsOf(path);

  const statuses = texts.filter((t) => t.text === STATUS);
  expect(statuses).toHaveLength(6);
  expect(Math.abs(statuses[0].middle - boxMiddle)).toBeLessThan(0.1);

  const references = texts.filter((t) => /^\d+ \/ A-\d+$/.test(t.text));
  expect(references.length).toBeGreaterThan(10);
  const em = await page.evaluate((all) => {
    const c = document.createElement('canvas').getContext('2d')!;
    c.font = '400 100px ui-sans-serif, system-ui, sans-serif';
    return Object.fromEntries(all.map((t) => [t, c.measureText(t).width / 100]));
  }, references.map((t) => t.text));
  for (const t of references) expect(Math.abs(t.width - em[t.text] * t.size), `${t.text}, page ${t.page}`).toBeLessThan(0.3);
});
