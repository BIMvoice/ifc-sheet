/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// e2e-lane: viewer-e2e

/**
 * "Add a drawing" stays inside the drawing area however much it lists. The demo has 90 rooms to pick for interior elevations: the panel
 * was 1142 px tall in a window of 900, with its first rooms above the top of the window, where nothing scrolls to.
 */

import { test, expect } from '@playwright/test';
import { openDemoSheet } from './wall-demo.helpers';

test('the panel\'s 90 rooms scroll inside it, the first and the last can be reached, and its heading and Close stay in view', async ({ page }) => {
  test.setTimeout(240000);
  // The first visit's privacy notice would lie over the end of the list for a while and take the click.
  await page.addInitScript(() => localStorage.setItem('ifclite.extensions.privacy-disclosure.v2', 'e2e acknowledged'));
  await openDemoSheet(page);
  await page.getByRole('button', { name: 'Add a drawing' }).first().click();
  const panel = page.getByRole('region', { name: 'Add a drawing' });
  await panel.getByRole('button', { name: /^Interior elevations/ }).click();
  const rooms = panel.getByRole('button').filter({ hasNotText: /^Close$/ });
  expect(await rooms.count()).toBeGreaterThan(50);

  for (const size of [{ width: 1400, height: 900 }, { width: 1280, height: 640 }]) {
    await page.setViewportSize(size);
    const area = (await page.locator('main').filter({ has: panel }).boundingBox())!, box = (await panel.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(area.y);
    expect(box.y + box.height).toBeLessThanOrEqual(area.y + area.height);
    for (const room of [rooms.last(), rooms.first()]) {
      await room.scrollIntoViewIfNeeded();
      await expect(room).toBeInViewport({ ratio: 1 });
      await expect(panel.getByRole('heading', { name: 'Add a drawing' })).toBeInViewport({ ratio: 1 });
      await expect(panel.getByRole('button', { name: 'Close' })).toBeInViewport({ ratio: 1 });
    }
  }

  // A room picked from the end of the list is drawn: its elevations open on a sheet and the panel closes.
  await rooms.last().click();
  await expect(panel).toHaveCount(0);
});
