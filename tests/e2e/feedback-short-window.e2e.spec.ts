/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// e2e-lane: viewer-e2e

/**
 * The Feedback form stays inside a short window. It is about 670 px tall with both context boxes ticked, and its
 * dialog was centred with no height bound: at 1366x620 (a 1366x768 laptop less the browser's bars) its close cross
 * was half above the window, and on a shorter one Cancel and Open GitHub were below it, with nothing to scroll.
 *
 * The mouse moves by coordinates and the wheel only. A locator click scrolls its target into view by itself, which
 * is how a page that could not be scrolled at all once passed every check.
 */

import { test, expect, type Locator, type Page } from '@playwright/test';

const WINDOW = { width: 1366, height: 560 };

async function boxOf(target: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = await target.boundingBox();
  if (!box) throw new Error('the element is not laid out');
  return box;
}

/** A click where the element is on screen now, or a failure when it is not: no scrolling into view. */
async function clickWhereItIs(page: Page, target: Locator): Promise<void> {
  const box = await boxOf(target);
  expect(box.y, 'top inside the window').toBeGreaterThanOrEqual(0);
  expect(box.y + box.height, 'bottom inside the window').toBeLessThanOrEqual(WINDOW.height);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

test('the Feedback form fits a short window, and the wheel reaches its last button', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ifc-lite:tours:v1', JSON.stringify({ notices: { 'ifcsheet-tour': '2026-01-01' }, tours: {} })));
  await page.setViewportSize(WINDOW);
  await page.goto('/');
  await clickWhereItIs(page, page.getByRole('button', { name: 'Feedback', exact: true }));

  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  // The opening animation scales the dialog: measure it at rest.
  await expect.poll(async () => (await boxOf(dialog)).height).toBeGreaterThan(300);
  await page.waitForTimeout(400);
  const frame = await boxOf(dialog);
  expect(frame.y, 'the dialog starts inside the window').toBeGreaterThanOrEqual(0);
  expect(frame.y + frame.height, 'the dialog ends inside the window').toBeLessThanOrEqual(WINDOW.height);

  // The close cross is in reach from the start.
  const close = dialog.getByRole('button', { name: 'Close' });
  const cross = await boxOf(close);
  expect(cross.y).toBeGreaterThanOrEqual(0);

  // The wheel, over the form, brings its last button in; the dialog itself does not move.
  await page.mouse.move(frame.x + frame.width / 2, frame.y + frame.height / 2);
  await page.mouse.wheel(0, 2000);
  const submit = dialog.getByRole('button', { name: 'Open GitHub' });
  await expect.poll(async () => { const b = await boxOf(submit); return b.y + b.height; }, { message: 'Open GitHub is above the window\'s bottom edge' }).toBeLessThanOrEqual(WINDOW.height);
  const after = await boxOf(dialog);
  expect(after.y).toBeGreaterThanOrEqual(0);
  expect(after.y + after.height).toBeLessThanOrEqual(WINDOW.height);

  // Cancel, where it now is, closes the form.
  await clickWhereItIs(page, dialog.getByRole('button', { name: 'Cancel' }));
  await expect(dialog).toBeHidden();
});
