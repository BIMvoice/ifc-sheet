/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// e2e-lane: viewer-e2e

/**
 * The start page's kept-work line does not put the demo button out of reach. The line first stood as three lines
 * of body text over the demo button: at 1280x800 the button was half under the window's edge. It is now small
 * enough for the button to stay whole in the window there, and on a short window the wheel alone brings it in.
 *
 * The mouse moves by coordinates and the wheel only: a locator click scrolls its target into view by itself.
 */

import { test, expect, type Locator, type Page } from '@playwright/test';

async function boxOf(target: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = await target.boundingBox();
  if (!box) throw new Error('the element is not laid out');
  return box;
}

/** The start page with a project kept from an earlier visit, and one file opened here before. */
async function startWithKeptWork(page: Page, window: { width: number; height: number }): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('ifc-lite:tours:v1', JSON.stringify({ notices: { 'ifcsheet-tour': '2026-01-01' }, tours: {} }));
    localStorage.setItem('ifc-lite:project:v1:placement-sha256-1m-v1:0000', '{}');
    localStorage.setItem('ifc-lite:recent-files', JSON.stringify([{ name: 'bloc-p4.ifc', size: 10, timestamp: 1 }]));
  });
  await page.setViewportSize(window);
  await page.goto('/');
  await expect(page.locator('[data-kept-work]')).toBeVisible();
}

const start = (page: Page) => page.locator('[data-testid="wall-start"]');
const demo = (page: Page) => start(page).getByRole('button', { name: /^No model at hand/ });

/** The lowest point of the start page that shows: the window's edge, or the footer's top where the page ends above it. */
async function floor(page: Page, window: { height: number }): Promise<number> {
  const area = await boxOf(start(page));
  return Math.min(window.height, area.y + area.height);
}

test('at 1280x800 the demo button is whole in the window with the kept-work line shown', async ({ page }) => {
  const window = { width: 1280, height: 800 };
  await startWithKeptWork(page, window);
  const button = await boxOf(demo(page));
  expect(button.y, 'its top shows').toBeGreaterThanOrEqual(0);
  expect(button.y + button.height, 'its bottom shows, with no scrolling').toBeLessThanOrEqual(await floor(page, window));
});

test('at 1366x620 the wheel alone brings the demo button in, and a click where it is opens the demo', async ({ page }) => {
  const window = { width: 1366, height: 620 };
  await startWithKeptWork(page, window);
  const area = await boxOf(start(page));
  await page.mouse.move(area.x + 200, area.y + area.height / 2);
  await page.mouse.wheel(0, 2000);
  const edge = await floor(page, window);
  await expect.poll(async () => { const b = await boxOf(demo(page)); return b.y + b.height; }, { message: 'the demo button is above the edge' }).toBeLessThanOrEqual(edge);
  const button = await boxOf(demo(page));
  expect(button.y).toBeGreaterThanOrEqual(area.y);
  await page.mouse.click(button.x + button.width / 2, button.y + button.height / 2);
  // The demo model loads: the start page goes.
  await expect(start(page)).toBeHidden({ timeout: 180000 });
});
