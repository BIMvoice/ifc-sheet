/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// e2e-lane: viewer-e2e

/** The issue panel is taller than a laptop screen: the wheel reaches its last parts, and the sheet behind stays where it is. */

import { test, expect } from '@playwright/test';
import { openDemoSheet } from './wall-demo.helpers';

test('the wheel reaches the books at the end of the issue panel', async ({ page }) => {
  test.setTimeout(240000);
  await openDemoSheet(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByRole('button', { name: 'Issue the set' }).click();
  const newBook = page.getByRole('button', { name: 'New book' });
  await expect(newBook).not.toBeInViewport();

  await page.getByLabel('Issue date', { exact: true }).hover();
  await page.mouse.wheel(0, 3000);

  await expect(newBook).toBeInViewport();
  await expect(page.getByText('All sheets', { exact: true })).toBeInViewport();
});
